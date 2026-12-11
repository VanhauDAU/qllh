import { describe, expect, it } from "vitest";
import { inspectOoxmlEntries } from "@qllh/domain";
import {
  contentDisposition,
  crossedThresholds,
  parseRange,
  parseZipDirectory,
  retryDelayMs,
  safeHeaders,
  usageBucket,
  usedPercent,
  VerifyRejection,
} from "@qllh/services";
import { buildDocx } from "../support/m04-zip";

/** Lấy danh mục trung tâm từ ZIP dựng sẵn (như đọc Range ở worker). */
function directoryOf(zip: Buffer) {
  const eocd = zip.length - 22;
  const size = zip.readUInt32LE(eocd + 12);
  const offset = zip.readUInt32LE(eocd + 16);
  return zip.subarray(offset, offset + size);
}

describe("M04 lưu trữ — danh mục ZIP (thiết kế 8.3 bước 3)", () => {
  it("đọc tên và kích thước các mục, nhận DOCX hợp lệ", () => {
    const entries = parseZipDirectory(directoryOf(buildDocx()));
    expect(entries.map((entry) => entry.name)).toEqual([
      "[Content_Types].xml",
      "_rels/.rels",
      "word/document.xml",
    ]);
    expect(inspectOoxmlEntries("WORD", entries)).toEqual({ ok: true });
  });

  it("chặn DOCX có macro", () => {
    const entries = parseZipDirectory(directoryOf(buildDocx({ macro: true })));
    expect(inspectOoxmlEntries("WORD", entries)).toEqual({
      ok: false,
      code: "MACRO_NOT_ALLOWED",
    });
  });

  it("danh mục hỏng → TYPE_MISMATCH", () => {
    const broken = Buffer.from(directoryOf(buildDocx()));
    broken.writeUInt32LE(0xdeadbeef, 0);
    expect(() => parseZipDirectory(broken)).toThrow(VerifyRejection);
  });
});

describe("M04 lưu trữ — quota (thiết kế 8.5)", () => {
  it("nhóm byte theo mục đích", () => {
    expect(usageBucket("DOCUMENT_FILE")).toBe("documentBytes");
    expect(usageBucket("DOCUMENT_THUMB")).toBe("documentBytes");
    // Ảnh nhật ký cũ (ngừng dùng, ADR 0013) tính vào media cho tới khi bị dọn.
    expect(usageBucket("JOURNAL_IMAGE")).toBe("mediaBytes");
    expect(usageBucket("CLASS_IMAGE")).toBe("mediaBytes");
  });

  it("chỉ báo ngưỡng vừa vượt, mỗi ngưỡng một lần", () => {
    expect(usedPercent(79n, 100n)).toBe(79);
    expect(crossedThresholds(70n, 85n, 100n)).toEqual([80]);
    expect(crossedThresholds(85n, 86n, 100n)).toEqual([]);
    expect(crossedThresholds(10n, 100n, 100n)).toEqual([80, 90, 100]);
    expect(crossedThresholds(0n, 1n, 0n)).toEqual([]);
  });
});

describe("M04 lưu trữ — phục vụ tệp (thiết kế 8.4, AT-020)", () => {
  it("header an toàn bắt buộc", () => {
    const headers = safeHeaders();
    expect(headers["X-Content-Type-Options"]).toBe("nosniff");
    expect(headers["Cache-Control"]).toBe("private, no-store");
    expect(headers["Referrer-Policy"]).toBe("no-referrer");
    expect(headers["Content-Security-Policy"]).toContain("sandbox");
    expect(headers["Content-Security-Policy"]).toContain("default-src 'none'");
    expect(headers["Content-Security-Policy"]).toContain(
      "frame-ancestors 'self'",
    );
  });

  it("chỉ nhận một khoảng bytes=", () => {
    expect(parseRange("bytes=0-99")).toBe("bytes=0-99");
    expect(parseRange("bytes=100-")).toBe("bytes=100-");
    expect(parseRange("bytes=-500")).toBe("bytes=-500");
    expect(parseRange("bytes=0-1,5-9")).toBeNull();
    expect(parseRange("bytes=-")).toBeNull();
    expect(parseRange("items=0-1")).toBeNull();
    expect(parseRange(null)).toBeNull();
  });

  it("tên tệp tiếng Việt/Trung an toàn trong Content-Disposition", () => {
    const value = contentDisposition("attachment", 'Bài "1"\r\n.pdf');
    expect(value.startsWith("attachment; ")).toBe(true);
    expect(value).not.toMatch(/[\r\n]/);
    expect(value).toContain("filename*=UTF-8''");
    expect(decodeURIComponent(value.split("filename*=UTF-8''")[1]!)).toContain(
      "Bài",
    );
  });
});

describe("M04 lưu trữ — thử lại xử lý", () => {
  it("lùi theo cấp số nhân từ 1 phút", () => {
    expect([1, 2, 3, 4].map(retryDelayMs)).toEqual([
      60_000, 120_000, 240_000, 480_000,
    ]);
  });
});
