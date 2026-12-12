/**
 * Bảng định dạng tệp M04 (quy tắc lưu trữ V1 mục 3, 5; ADR 0007 quyết định 2;
 * thiết kế M04 mục 8.1, 8.3). Thuần TypeScript, không dependency: nhận dạng
 * định dạng bằng chữ ký byte tự viết (M04-D13, không dùng `file-type`).
 * Đơn vị dung lượng thập phân: 1 MB = 1.000.000 byte (STORAGE-012).
 * Thuộc phần nền — sửa theo docs/02-tong-quan/m04-phan-cong.md mục 3.
 */

const MB = 1_000_000;

export const formatGroups = [
  "PDF",
  "WORD",
  "EXCEL",
  "POWERPOINT",
  "TEXT",
  "CSV",
  "IMAGE",
  "GIF",
  "AUDIO",
  "VIDEO",
] as const;
export type FormatGroup = (typeof formatGroups)[number];

/** Trần byte theo nhóm định dạng (quy tắc lưu trữ V1 mục 3). Admin chỉ được hạ. */
export const FORMAT_MAX_BYTES: Record<FormatGroup, number> = {
  PDF: 100 * MB,
  WORD: 50 * MB,
  EXCEL: 50 * MB,
  POWERPOINT: 100 * MB,
  TEXT: 5 * MB,
  CSV: 20 * MB,
  IMAGE: 20 * MB,
  GIF: 10 * MB,
  AUDIO: 50 * MB,
  VIDEO: 200 * MB,
};

type ExtensionRule = { group: FormatGroup; mime: string };

/** Đuôi cho phép → nhóm + MIME phục vụ. Đuôi không có ở đây là không cho phép. */
export const ALLOWED_EXTENSIONS: Readonly<Record<string, ExtensionRule>> = {
  pdf: { group: "PDF", mime: "application/pdf" },
  docx: {
    group: "WORD",
    mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  },
  xlsx: {
    group: "EXCEL",
    mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  },
  pptx: {
    group: "POWERPOINT",
    mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  },
  txt: { group: "TEXT", mime: "text/plain; charset=utf-8" },
  csv: { group: "CSV", mime: "text/csv; charset=utf-8" },
  jpg: { group: "IMAGE", mime: "image/jpeg" },
  jpeg: { group: "IMAGE", mime: "image/jpeg" },
  png: { group: "IMAGE", mime: "image/png" },
  webp: { group: "IMAGE", mime: "image/webp" },
  gif: { group: "GIF", mime: "image/gif" },
  mp3: { group: "AUDIO", mime: "audio/mpeg" },
  m4a: { group: "AUDIO", mime: "audio/mp4" },
  wav: { group: "AUDIO", mime: "audio/wav" },
  ogg: { group: "AUDIO", mime: "audio/ogg" },
  mp4: { group: "VIDEO", mime: "video/mp4" },
  webm: { group: "VIDEO", mime: "video/webm" },
};

/**
 * Đuôi bị chặn tường minh (quy tắc lưu trữ V1 mục 5 + Q11): trả
 * `FILE_TYPE_BLOCKED` thay vì `FILE_TYPE_NOT_ALLOWED` để giải thích rõ hơn.
 */
export const BLOCKED_EXTENSIONS: ReadonlySet<string> = new Set([
  // Thực thi / hệ thống
  "exe",
  "msi",
  "apk",
  "bat",
  "cmd",
  "com",
  "dll",
  "sys",
  "iso",
  "dmg",
  "scr",
  "jar",
  // Script / website
  "js",
  "mjs",
  "php",
  "py",
  "sh",
  "ps1",
  "vbs",
  "html",
  "htm",
  "xhtml",
  // Ảnh có mã hoạt động
  "svg",
  // Office chứa macro và Office đời cũ (Q11)
  "docm",
  "xlsm",
  "pptm",
  "doc",
  "xls",
  "ppt",
  // Tệp nén
  "zip",
  "rar",
  "7z",
  "tar",
  "gz",
]);

/**
 * Nhóm xem trước được trong trình duyệt. Word/Excel/PowerPoint/CSV được giao
 * diện tự đọc và vẽ lại thành phần tử React (không chạy macro/mã trong tệp,
 * không nhúng nguyên bản) — chủ dự án duyệt 10/12/2026, ADR 0007 bổ sung.
 */
export const PREVIEWABLE_GROUPS: ReadonlySet<FormatGroup> = new Set([
  "PDF",
  "WORD",
  "EXCEL",
  "POWERPOINT",
  "TEXT",
  "CSV",
  "IMAGE",
  "GIF",
  "AUDIO",
  "VIDEO",
]);

export function isPreviewable(group: FormatGroup) {
  return PREVIEWABLE_GROUPS.has(group);
}

// ---------------------------------------------------------------------------
// Mục đích đối tượng (MediaPurpose) và giới hạn theo mục đích
// ---------------------------------------------------------------------------

export const m04UploadPurposes = [
  "DOCUMENT_FILE",
  "SUBMISSION_FILE",
  "GRADE_FILE",
] as const;
export type M04UploadPurpose = (typeof m04UploadPurposes)[number];

/** Nhóm cho phép + trần byte riêng của mục đích (giới hạn thấp nhất thắng). */
export const PURPOSE_RULES: Record<
  M04UploadPurpose,
  { groups: readonly FormatGroup[]; maxBytes: number }
> = {
  DOCUMENT_FILE: { groups: formatGroups, maxBytes: 200 * MB },
  // S13-C: tệp bài nộp và tệp chữa ≤ 50 MB, kể cả video.
  SUBMISSION_FILE: { groups: formatGroups, maxBytes: 50 * MB },
  GRADE_FILE: { groups: formatGroups, maxBytes: 50 * MB },
};

export type ExtensionCheck =
  | { ok: true; extension: string; group: FormatGroup; mime: string }
  | { ok: false; code: "FILE_TYPE_BLOCKED" | "FILE_TYPE_NOT_ALLOWED" };

/** Lấy đuôi (chữ thường) từ tên tệp; tên không có đuôi trả chuỗi rỗng. */
export function fileExtension(name: string) {
  const base = name.trim().split(/[\\/]/).pop() ?? "";
  const dot = base.lastIndexOf(".");
  if (dot <= 0 || dot === base.length - 1) return "";
  return base.slice(dot + 1).toLowerCase();
}

/**
 * Kiểm tra đuôi theo mục đích (bước 1 của 8.1). Tên có nhiều đuôi kiểu
 * `bai.pdf.exe` lấy đuôi cuối; đuôi giữa bị chặn (`.exe.pdf`) vẫn qua bước này
 * nhưng sẽ trượt ở bước chữ ký byte.
 */
export function checkExtension(
  name: string,
  purpose: M04UploadPurpose,
): ExtensionCheck {
  const extension = fileExtension(name);
  if (!extension || BLOCKED_EXTENSIONS.has(extension))
    return {
      ok: false,
      code: extension ? "FILE_TYPE_BLOCKED" : "FILE_TYPE_NOT_ALLOWED",
    };
  const rule = ALLOWED_EXTENSIONS[extension];
  if (!rule || !PURPOSE_RULES[purpose].groups.includes(rule.group))
    return { ok: false, code: "FILE_TYPE_NOT_ALLOWED" };
  return { ok: true, extension, group: rule.group, mime: rule.mime };
}

/**
 * Trần byte đang áp dụng = min(trần nhóm, trần mục đích, cấu hình Admin).
 * Cấu hình Admin vượt trần bị bỏ qua (Admin chỉ được hạ, STORAGE-053/054).
 */
export function effectiveMaxBytes(
  group: FormatGroup,
  purpose: M04UploadPurpose,
  adminMaxBytes?: number | null,
) {
  const ceiling = Math.min(
    FORMAT_MAX_BYTES[group],
    PURPOSE_RULES[purpose].maxBytes,
  );
  if (!adminMaxBytes || !Number.isFinite(adminMaxBytes) || adminMaxBytes <= 0)
    return ceiling;
  return Math.min(ceiling, Math.floor(adminMaxBytes));
}

/** Tên hiển thị an toàn: NFC, bỏ ký tự điều khiển/đường dẫn, ≤200 ký tự. */
export function sanitizeFileName(name: string) {
  const cleaned = name
    .normalize("NFC")
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, "")
    .replace(/[\\/]/g, "_")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+/, "");
  return cleaned.slice(0, 200);
}

// ---------------------------------------------------------------------------
// Chữ ký byte (thiết kế 8.3 bước 2)
// ---------------------------------------------------------------------------

export const detectedKinds = [
  "PDF",
  "PNG",
  "JPEG",
  "WEBP",
  "GIF",
  "ZIP",
  "OLE",
  "MP3",
  "MP4",
  "WAV",
  "OGG",
  "WEBM",
  "TEXT",
] as const;
export type DetectedKind = (typeof detectedKinds)[number];

function startsWith(head: Uint8Array, bytes: readonly number[], offset = 0) {
  if (head.length < offset + bytes.length) return false;
  return bytes.every((byte, index) => head[offset + index] === byte);
}

function ascii(head: Uint8Array, offset: number, length: number) {
  if (head.length < offset + length) return "";
  return String.fromCharCode(...head.subarray(offset, offset + length));
}

/** Brand `ftyp` của MP4/M4A hợp lệ (ISO BMFF); QuickTime `qt  ` không nhận. */
const MP4_BRANDS = new Set([
  "isom",
  "iso2",
  "iso4",
  "iso5",
  "iso6",
  "mp41",
  "mp42",
  "avc1",
  "dash",
  "M4A ",
  "M4B ",
  "M4V ",
  "MSNV",
  "f4v ",
]);

/**
 * UTF-8 hợp lệ và không có byte NUL/điều khiển lạ (TXT/CSV). Kiểm tra trên
 * phần đầu tệp; chuỗi đa byte bị cắt ở cuối buffer được chấp nhận.
 */
export function isLikelyUtf8Text(head: Uint8Array) {
  let index = head[0] === 0xef && head[1] === 0xbb && head[2] === 0xbf ? 3 : 0;
  while (index < head.length) {
    const byte = head[index]!;
    if (byte < 0x80) {
      // Cho phép tab, xuống dòng, CR, form feed; chặn NUL và điều khiển khác.
      if (byte < 0x20 && ![0x09, 0x0a, 0x0c, 0x0d].includes(byte)) return false;
      if (byte === 0x7f) return false;
      index += 1;
      continue;
    }
    const length =
      byte >= 0xc2 && byte <= 0xdf
        ? 2
        : byte >= 0xe0 && byte <= 0xef
          ? 3
          : byte >= 0xf0 && byte <= 0xf4
            ? 4
            : 0;
    if (length === 0) return false;
    for (let next = 1; next < length; next += 1) {
      const position = index + next;
      if (position >= head.length) return true;
      if ((head[position]! & 0xc0) !== 0x80) return false;
    }
    index += length;
  }
  return true;
}

/** Nhận dạng loại thật từ các byte đầu (≥ 64 KB khuyến nghị cho TEXT). */
export function detectKind(head: Uint8Array): DetectedKind | null {
  if (startsWith(head, [0x25, 0x50, 0x44, 0x46, 0x2d])) return "PDF";
  if (startsWith(head, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    return "PNG";
  if (startsWith(head, [0xff, 0xd8, 0xff])) return "JPEG";
  if (ascii(head, 0, 4) === "RIFF" && ascii(head, 8, 4) === "WEBP")
    return "WEBP";
  if (ascii(head, 0, 4) === "RIFF" && ascii(head, 8, 4) === "WAVE")
    return "WAV";
  if (ascii(head, 0, 6) === "GIF87a" || ascii(head, 0, 6) === "GIF89a")
    return "GIF";
  if (startsWith(head, [0x50, 0x4b, 0x03, 0x04])) return "ZIP";
  if (startsWith(head, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]))
    return "OLE";
  if (ascii(head, 0, 4) === "OggS") return "OGG";
  if (startsWith(head, [0x1a, 0x45, 0xdf, 0xa3])) return "WEBM";
  if (ascii(head, 4, 4) === "ftyp" && MP4_BRANDS.has(ascii(head, 8, 4)))
    return "MP4";
  if (ascii(head, 0, 3) === "ID3") return "MP3";
  // MPEG audio frame sync (11 bit 1) + layer III.
  if (head.length >= 2 && head[0] === 0xff && (head[1]! & 0xe6) === 0xe2)
    return "MP3";
  if (head.length > 0 && isLikelyUtf8Text(head)) return "TEXT";
  return null;
}

const EXPECTED_KINDS: Record<string, readonly DetectedKind[]> = {
  pdf: ["PDF"],
  docx: ["ZIP"],
  xlsx: ["ZIP"],
  pptx: ["ZIP"],
  txt: ["TEXT"],
  csv: ["TEXT"],
  jpg: ["JPEG"],
  jpeg: ["JPEG"],
  png: ["PNG"],
  webp: ["WEBP"],
  gif: ["GIF"],
  mp3: ["MP3"],
  m4a: ["MP4"],
  wav: ["WAV"],
  ogg: ["OGG"],
  mp4: ["MP4"],
  webm: ["WEBM"],
};

/** Đuôi và chữ ký phải cùng loại; không thì `TYPE_MISMATCH` (AT-019). */
export function signatureMatches(extension: string, kind: DetectedKind | null) {
  if (!kind) return false;
  return EXPECTED_KINDS[extension]?.includes(kind) ?? false;
}

// ---------------------------------------------------------------------------
// Cấu trúc tối thiểu (thiết kế 8.3 bước 3)
// ---------------------------------------------------------------------------

/** PDF phải có `%%EOF` trong 1 KB cuối. */
export function pdfHasEof(tail: Uint8Array) {
  const text = ascii(
    tail,
    Math.max(0, tail.length - 1024),
    Math.min(1024, tail.length),
  );
  return text.includes("%%EOF");
}

export const OOXML_LIMITS = {
  /** Số mục tối đa trong danh mục ZIP. */
  maxEntries: 10_000,
  /** Tỉ lệ (tổng kích thước giải nén / kích thước nén) tối đa — chặn ZIP bomb. */
  maxCompressionRatio: 100,
  /** Tổng kích thước giải nén tối đa. */
  maxUncompressedBytes: 1_000_000_000,
} as const;

const OOXML_ROOT: Partial<Record<FormatGroup, string>> = {
  WORD: "word/",
  EXCEL: "xl/",
  POWERPOINT: "ppt/",
};

export type ZipEntry = {
  name: string;
  compressedBytes: number;
  uncompressedBytes: number;
};

export type OoxmlCheck =
  { ok: true } | { ok: false; code: "TYPE_MISMATCH" | "MACRO_NOT_ALLOWED" };

/**
 * Kiểm tra danh mục ZIP của DOCX/XLSX/PPTX (không giải nén): có
 * `[Content_Types].xml` + thư mục đúng loại; không macro/ActiveX nhị phân;
 * số mục và tỉ lệ nén trong giới hạn.
 */
export function inspectOoxmlEntries(
  group: FormatGroup,
  entries: readonly ZipEntry[],
): OoxmlCheck {
  const root = OOXML_ROOT[group];
  if (!root || entries.length === 0 || entries.length > OOXML_LIMITS.maxEntries)
    return { ok: false, code: "TYPE_MISMATCH" };
  let compressed = 0;
  let uncompressed = 0;
  let hasContentTypes = false;
  let hasRoot = false;
  for (const entry of entries) {
    const name = entry.name.replace(/\\/g, "/");
    const lower = name.toLowerCase();
    if (lower.includes("../") || lower.startsWith("/"))
      return { ok: false, code: "TYPE_MISMATCH" };
    if (name === "[Content_Types].xml") hasContentTypes = true;
    if (name.startsWith(root)) hasRoot = true;
    if (
      lower.endsWith("vbaproject.bin") ||
      lower.endsWith("vbadata.xml") ||
      (lower.includes("/activex/") && lower.endsWith(".bin"))
    )
      return { ok: false, code: "MACRO_NOT_ALLOWED" };
    compressed += Math.max(0, entry.compressedBytes);
    uncompressed += Math.max(0, entry.uncompressedBytes);
  }
  if (!hasContentTypes || !hasRoot) return { ok: false, code: "TYPE_MISMATCH" };
  if (uncompressed > OOXML_LIMITS.maxUncompressedBytes)
    return { ok: false, code: "TYPE_MISMATCH" };
  if (
    compressed > 0 &&
    uncompressed / compressed > OOXML_LIMITS.maxCompressionRatio
  )
    return { ok: false, code: "TYPE_MISMATCH" };
  return { ok: true };
}
