/**
 * Đọc tệp ZIP (DOCX/XLSX/PPTX) ngay trên trình duyệt, không thêm thư viện:
 * đọc thư mục trung tâm rồi giải nén từng mục khi cần bằng
 * `DecompressionStream("deflate-raw")`. Chỉ hỗ trợ "stored" (0) và
 * "deflate" (8) — đủ cho Office; có giới hạn chống tệp nén bom.
 */

/** Giới hạn kích thước sau giải nén của một mục (chống ZIP bomb). */
export const MAX_ENTRY_BYTES = 64 * 1024 * 1024;
/** Giới hạn tổng byte giải nén trong một lần xem. */
const MAX_TOTAL_BYTES = 256 * 1024 * 1024;

export class OfficeParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OfficeParseError";
  }
}

type Entry = {
  name: string;
  method: number;
  compressedSize: number;
  size: number;
  offset: number;
};

export type ZipArchive = {
  names: string[];
  has(name: string): boolean;
  bytes(name: string): Promise<Uint8Array | null>;
  text(name: string): Promise<string | null>;
};

const decoder = new TextDecoder("utf-8");

function findEndOfCentralDirectory(view: DataView) {
  // Bản ghi EOCD dài ≥ 22 byte, có thể kèm chú thích ≤ 65.535 byte.
  const min = Math.max(0, view.byteLength - 22 - 0xffff);
  for (let index = view.byteLength - 22; index >= min; index -= 1)
    if (view.getUint32(index, true) === 0x06054b50) return index;
  throw new OfficeParseError("ZIP_EOCD_NOT_FOUND");
}

async function inflate(data: Uint8Array<ArrayBuffer>, expected: number) {
  const stream = new ReadableStream<BufferSource>({
    start(controller) {
      controller.enqueue(data);
      controller.close();
    },
  }).pipeThrough(new DecompressionStream("deflate-raw"));
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_ENTRY_BYTES || total > expected + 1024) {
      await reader.cancel();
      throw new OfficeParseError("ZIP_ENTRY_TOO_LARGE");
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

export function readZip(buffer: ArrayBuffer): ZipArchive {
  const view = new DataView(buffer);
  if (buffer.byteLength < 22) throw new OfficeParseError("ZIP_TOO_SMALL");
  const eocd = findEndOfCentralDirectory(view);
  const count = view.getUint16(eocd + 10, true);
  let cursor = view.getUint32(eocd + 16, true);
  const entries = new Map<string, Entry>();
  for (let index = 0; index < count; index += 1) {
    if (
      cursor + 46 > buffer.byteLength ||
      view.getUint32(cursor, true) !== 0x02014b50
    )
      throw new OfficeParseError("ZIP_BAD_CENTRAL_DIRECTORY");
    const method = view.getUint16(cursor + 10, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const size = view.getUint32(cursor + 24, true);
    const nameLength = view.getUint16(cursor + 28, true);
    const extraLength = view.getUint16(cursor + 30, true);
    const commentLength = view.getUint16(cursor + 32, true);
    const offset = view.getUint32(cursor + 42, true);
    const name = decoder.decode(
      new Uint8Array(buffer, cursor + 46, nameLength),
    );
    entries.set(name.replace(/^\/+/, ""), {
      name,
      method,
      compressedSize,
      size,
      offset,
    });
    cursor += 46 + nameLength + extraLength + commentLength;
  }

  let used = 0;
  async function bytes(name: string) {
    const entry = entries.get(name);
    if (!entry) return null;
    if (entry.size > MAX_ENTRY_BYTES)
      throw new OfficeParseError("ZIP_ENTRY_TOO_LARGE");
    used += entry.size;
    if (used > MAX_TOTAL_BYTES) throw new OfficeParseError("ZIP_TOO_LARGE");
    const local = entry.offset;
    if (
      local + 30 > buffer.byteLength ||
      view.getUint32(local, true) !== 0x04034b50
    )
      throw new OfficeParseError("ZIP_BAD_LOCAL_HEADER");
    const start =
      local +
      30 +
      view.getUint16(local + 26, true) +
      view.getUint16(local + 28, true);
    const end = start + entry.compressedSize;
    if (end > buffer.byteLength) throw new OfficeParseError("ZIP_TRUNCATED");
    const data = new Uint8Array(buffer, start, entry.compressedSize);
    if (entry.method === 0) return data.slice();
    if (entry.method === 8) return inflate(data, entry.size);
    throw new OfficeParseError("ZIP_UNSUPPORTED_METHOD");
  }

  return {
    names: [...entries.keys()],
    has: (name) => entries.has(name),
    bytes,
    async text(name) {
      const data = await bytes(name);
      return data ? decoder.decode(data) : null;
    },
  };
}

/** Đường dẫn tuyệt đối trong gói từ target tương đối của tệp `.rels`. */
export function resolvePart(base: string, target: string) {
  if (target.startsWith("/")) return target.slice(1);
  const parts = base.split("/").slice(0, -1);
  for (const piece of target.split("/")) {
    if (piece === "..") parts.pop();
    else if (piece && piece !== ".") parts.push(piece);
  }
  return parts.join("/");
}

/** Tệp quan hệ của một part: `word/document.xml` → `word/_rels/document.xml.rels`. */
export function relsPath(part: string) {
  const index = part.lastIndexOf("/");
  return `${part.slice(0, index + 1)}_rels/${part.slice(index + 1)}.rels`;
}
