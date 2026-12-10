/**
 * Đọc và kiểm tra nội dung đối tượng đã tải lên (thiết kế 8.3 bước 1–4).
 * Không phụ thuộc DB; mọi lỗi định dạng ném `VerifyRejection` (mã người đọc
 * được), lỗi khác coi là lỗi kỹ thuật để thử lại.
 */
import { createHash } from "node:crypto";
import type { Readable } from "node:stream";
import sharp, { type Metadata, type Sharp } from "sharp";
import {
  ALLOWED_EXTENSIONS,
  detectKind,
  inspectOoxmlEntries,
  M04_LIMITS,
  pdfHasEof,
  signatureMatches,
  type FormatGroup,
  type MediaPurpose,
  type ZipEntry,
} from "@qllh/domain";
import { getObject } from "./s3";

const HEAD_BYTES = 64 * 1024;
const TAIL_BYTES = 1024;
/** EOCD (22 byte) + chú thích ZIP tối đa 65 535 byte. */
const ZIP_EOCD_WINDOW = 22 + 65_535;
const ZIP_DIRECTORY_MAX = 16 * 1024 * 1024;

export class VerifyRejection extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

export type Thumbnail = { body: Buffer; width: number; height: number };

export type Inspected = {
  detectedMime: string;
  /** Byte sẽ lưu ở `r/` (ảnh: bản xử lý lại). */
  bytes: number;
  checksumSha256: string;
  width: number | null;
  height: number | null;
  /** Ảnh xử lý lại; `null` → copy server-side nguyên bản. */
  output: Buffer | null;
  /** Ảnh thu nhỏ WebP 480 px (chỉ ảnh tài liệu). */
  thumbnail: Thumbnail | null;
};

type Source = {
  key: string;
  extension: string;
  group: FormatGroup;
  purpose: MediaPurpose;
  expectedBytes: number;
  maxMegapixels: number;
};

async function readAll(body: Readable) {
  const chunks: Buffer[] = [];
  for await (const chunk of body) chunks.push(Buffer.from(chunk as Uint8Array));
  return Buffer.concat(chunks);
}

/** Đọc luồng một lần: SHA-256, 64 KB đầu, 1 KB cuối, tổng byte. */
async function scanStream(body: Readable) {
  const hash = createHash("sha256");
  const head: Buffer[] = [];
  let headLength = 0;
  let tail = Buffer.alloc(0);
  let total = 0;
  for await (const raw of body) {
    const chunk = Buffer.from(raw as Uint8Array);
    hash.update(chunk);
    total += chunk.length;
    if (headLength < HEAD_BYTES) {
      const piece = chunk.subarray(0, HEAD_BYTES - headLength);
      head.push(piece);
      headLength += piece.length;
    }
    tail = Buffer.concat([tail, chunk]).subarray(-TAIL_BYTES);
  }
  return {
    checksum: hash.digest("hex"),
    head: Buffer.concat(head),
    tail,
    total,
  };
}

/** Danh mục trung tâm ZIP qua hai lần đọc Range, không giải nén. */
export async function readZipEntries(key: string, size: number) {
  const window = Math.min(size, ZIP_EOCD_WINDOW);
  const tail = await readAll(
    (await getObject(key, `bytes=${size - window}-${size - 1}`)).body,
  );
  let eocd = -1;
  for (let index = tail.length - 22; index >= 0; index -= 1)
    if (tail.readUInt32LE(index) === 0x06054b50) {
      eocd = index;
      break;
    }
  if (eocd < 0) throw new VerifyRejection("TYPE_MISMATCH");
  const count = tail.readUInt16LE(eocd + 10);
  const directoryBytes = tail.readUInt32LE(eocd + 12);
  const directoryOffset = tail.readUInt32LE(eocd + 16);
  // ZIP64 hoặc danh mục quá lớn: OOXML hợp lệ ≤100 MB không cần.
  if (
    count === 0xffff ||
    directoryOffset === 0xffffffff ||
    directoryBytes > ZIP_DIRECTORY_MAX ||
    directoryOffset + directoryBytes > size
  )
    throw new VerifyRejection("TYPE_MISMATCH");
  const directory = await readAll(
    (
      await getObject(
        key,
        `bytes=${directoryOffset}-${directoryOffset + directoryBytes - 1}`,
      )
    ).body,
  );
  return parseZipDirectory(directory);
}

export function parseZipDirectory(directory: Buffer): ZipEntry[] {
  const entries: ZipEntry[] = [];
  let offset = 0;
  while (offset + 46 <= directory.length) {
    if (directory.readUInt32LE(offset) !== 0x02014b50)
      throw new VerifyRejection("TYPE_MISMATCH");
    const nameLength = directory.readUInt16LE(offset + 28);
    const extraLength = directory.readUInt16LE(offset + 30);
    const commentLength = directory.readUInt16LE(offset + 32);
    const end = offset + 46 + nameLength;
    if (end > directory.length) throw new VerifyRejection("TYPE_MISMATCH");
    entries.push({
      name: directory.subarray(offset + 46, end).toString("utf8"),
      compressedBytes: directory.readUInt32LE(offset + 20),
      uncompressedBytes: directory.readUInt32LE(offset + 24),
    });
    offset = end + extraLength + commentLength;
  }
  return entries;
}

const IMAGE_OUTPUT: Record<string, (image: Sharp) => Sharp> = {
  jpg: (image) => image.jpeg({ quality: 90 }),
  jpeg: (image) => image.jpeg({ quality: 90 }),
  png: (image) => image.png({ compressionLevel: 9 }),
  webp: (image) => image.webp({ quality: 90 }),
};

async function thumbnailOf(input: Buffer): Promise<Thumbnail> {
  const { data, info } = await sharp(input, { animated: false })
    .resize({ width: M04_LIMITS.thumbnailWidth, withoutEnlargement: true })
    .webp({ quality: 80 })
    .toBuffer({ resolveWithObject: true });
  return { body: data, width: info.width, height: info.height };
}

/**
 * Ảnh: kiểm megapixel, xoay theo EXIF, bỏ toàn bộ metadata/GPS, giữ định
 * dạng (STORAGE-027). GIF động giữ nguyên byte. Ảnh hỏng → `TYPE_MISMATCH`.
 */
async function processImage(source: Source, input: Buffer) {
  let metadata: Metadata;
  try {
    metadata = await sharp(input, { animated: true }).metadata();
  } catch {
    throw new VerifyRejection("TYPE_MISMATCH");
  }
  const width = metadata.width ?? 0;
  const height = metadata.pageHeight ?? metadata.height ?? 0;
  if (!width || !height) throw new VerifyRejection("TYPE_MISMATCH");
  if (width * height > source.maxMegapixels * 1_000_000)
    throw new VerifyRejection("IMAGE_TOO_LARGE");
  const limitInputPixels = source.maxMegapixels * 1_000_000;
  let output: Buffer | null = null;
  let finalWidth = width;
  let finalHeight = height;
  if (source.extension !== "gif") {
    const encode = IMAGE_OUTPUT[source.extension];
    if (!encode) throw new VerifyRejection("TYPE_MISMATCH");
    try {
      output = await encode(
        sharp(input, {
          failOn: "error",
          limitInputPixels: limitInputPixels,
        }).rotate(),
      ).toBuffer();
      const after = await sharp(output).metadata();
      finalWidth = after.width ?? width;
      finalHeight = after.height ?? height;
    } catch {
      throw new VerifyRejection("TYPE_MISMATCH");
    }
  }
  const thumbnail =
    source.purpose === "DOCUMENT_FILE"
      ? await thumbnailOf(output ?? input).catch(() => null)
      : null;
  return { output, thumbnail, width: finalWidth, height: finalHeight };
}

export async function inspectObject(source: Source): Promise<Inspected> {
  const rule = ALLOWED_EXTENSIONS[source.extension];
  if (!rule || rule.group !== source.group)
    throw new VerifyRejection("FILE_TYPE_NOT_ALLOWED");
  const isImage = source.group === "IMAGE" || source.group === "GIF";
  const object = await getObject(source.key);

  if (isImage) {
    const input = await readAll(object.body);
    if (input.length !== source.expectedBytes)
      throw new VerifyRejection("UPLOAD_MISMATCH");
    if (input.length === 0) throw new VerifyRejection("FILE_EMPTY");
    if (
      !signatureMatches(
        source.extension,
        detectKind(input.subarray(0, HEAD_BYTES)),
      )
    )
      throw new VerifyRejection("TYPE_MISMATCH");
    const image = await processImage(source, input);
    const stored = image.output ?? input;
    return {
      detectedMime: rule.mime,
      bytes: stored.length,
      checksumSha256: createHash("sha256").update(stored).digest("hex"),
      width: image.width,
      height: image.height,
      output: image.output,
      thumbnail: image.thumbnail,
    };
  }

  const scanned = await scanStream(object.body);
  if (scanned.total !== source.expectedBytes)
    throw new VerifyRejection("UPLOAD_MISMATCH");
  if (scanned.total === 0) throw new VerifyRejection("FILE_EMPTY");
  const kind = detectKind(scanned.head);
  if (!signatureMatches(source.extension, kind))
    throw new VerifyRejection("TYPE_MISMATCH");
  if (source.group === "PDF" && !pdfHasEof(scanned.tail))
    throw new VerifyRejection("TYPE_MISMATCH");
  if (kind === "ZIP") {
    const check = inspectOoxmlEntries(
      source.group,
      await readZipEntries(source.key, scanned.total),
    );
    if (!check.ok) throw new VerifyRejection(check.code);
  }
  return {
    detectedMime: rule.mime,
    bytes: scanned.total,
    checksumSha256: scanned.checksum,
    width: null,
    height: null,
    output: null,
    thumbnail: null,
  };
}
