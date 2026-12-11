import { describe, expect, it } from "vitest";
import {
  ALLOWED_EXTENSIONS,
  BLOCKED_EXTENSIONS,
  FORMAT_MAX_BYTES,
  M04_SETTING_BOUNDS,
  M04_SETTING_DEFAULTS,
  checkExtension,
  detectExternalProvider,
  detectKind,
  effectiveMaxBytes,
  fileExtension,
  formatJournalCode,
  inspectOoxmlEntries,
  m04ErrorCodes,
  pdfHasEof,
  sanitizeFileName,
  signatureMatches,
  type M04SettingKey,
} from "@qllh/domain";
import { messages } from "@qllh/i18n";
import { memberAccessMode } from "@qllh/services";

const bytes = (...values: Array<number | string>) =>
  new Uint8Array(
    values.flatMap((value) =>
      typeof value === "string"
        ? [...new TextEncoder().encode(value)]
        : [value],
    ),
  );

describe("định dạng tải lên (thiết kế M04 mục 5.1, 8.3)", () => {
  it("đuôi cho phép theo mục đích; đuôi cũ/macro/script bị chặn", () => {
    expect(checkExtension("Bài 1.PDF", "DOCUMENT_FILE")).toMatchObject({
      ok: true,
      extension: "pdf",
      group: "PDF",
    });
    expect(checkExtension("anh.png", "JOURNAL_IMAGE")).toMatchObject({
      ok: true,
      group: "IMAGE",
    });
    expect(checkExtension("bai.pdf", "JOURNAL_IMAGE")).toEqual({
      ok: false,
      code: "FILE_TYPE_NOT_ALLOWED",
    });
    for (const name of [
      "a.doc",
      "a.xls",
      "a.ppt",
      "a.docm",
      "a.svg",
      "a.exe",
      "a.zip",
      "bai.pdf.exe",
    ])
      expect(checkExtension(name, "DOCUMENT_FILE")).toEqual({
        ok: false,
        code: "FILE_TYPE_BLOCKED",
      });
    expect(checkExtension("README", "DOCUMENT_FILE")).toEqual({
      ok: false,
      code: "FILE_TYPE_NOT_ALLOWED",
    });
    expect(fileExtension(".env")).toBe("");
    for (const extension of Object.keys(ALLOWED_EXTENSIONS))
      expect(BLOCKED_EXTENSIONS.has(extension)).toBe(false);
  });

  it("trần byte = min(nhóm, mục đích, Admin); Admin không nâng được", () => {
    expect(effectiveMaxBytes("VIDEO", "DOCUMENT_FILE")).toBe(200_000_000);
    expect(effectiveMaxBytes("PDF", "DOCUMENT_FILE", 5_000_000)).toBe(
      5_000_000,
    );
    expect(effectiveMaxBytes("PDF", "DOCUMENT_FILE", 999_000_000)).toBe(
      FORMAT_MAX_BYTES.PDF,
    );
    expect(effectiveMaxBytes("GIF", "JOURNAL_IMAGE")).toBe(10_000_000);
    expect(effectiveMaxBytes("IMAGE", "JOURNAL_IMAGE", 0)).toBe(20_000_000);
  });

  it("chữ ký byte khớp đuôi; đổi đuôi thì không khớp", () => {
    const pdf = bytes("%PDF-1.7\n");
    const png = bytes(
      0x89,
      0x50,
      0x4e,
      0x47,
      0x0d,
      0x0a,
      0x1a,
      0x0a,
      0,
      0,
      0,
      0,
    );
    const zip = bytes(0x50, 0x4b, 0x03, 0x04, 0, 0, 0, 0);
    const exe = bytes(0x4d, 0x5a, 0x90, 0, 3, 0, 0, 0);
    expect(detectKind(pdf)).toBe("PDF");
    expect(detectKind(png)).toBe("PNG");
    expect(signatureMatches("pdf", detectKind(pdf))).toBe(true);
    expect(signatureMatches("docx", detectKind(zip))).toBe(true);
    expect(signatureMatches("pdf", detectKind(png))).toBe(false);
    expect(signatureMatches("png", detectKind(exe))).toBe(false);
    expect(signatureMatches("txt", detectKind(bytes("Xin chào 你好\n")))).toBe(
      true,
    );
    expect(pdfHasEof(bytes("...\n%%EOF\n"))).toBe(true);
    expect(pdfHasEof(bytes("cắt dở"))).toBe(false);
  });

  it("OOXML: chặn macro/ActiveX, cấu trúc sai và ZIP bomb", () => {
    const entry = (name: string, compressed = 100, uncompressed = 300) => ({
      name,
      compressedBytes: compressed,
      uncompressedBytes: uncompressed,
    });
    const docx = [entry("[Content_Types].xml"), entry("word/document.xml")];
    expect(inspectOoxmlEntries("WORD", docx)).toEqual({ ok: true });
    expect(
      inspectOoxmlEntries("WORD", [...docx, entry("word/vbaProject.bin")]),
    ).toEqual({ ok: false, code: "MACRO_NOT_ALLOWED" });
    expect(
      inspectOoxmlEntries("EXCEL", [
        entry("[Content_Types].xml"),
        entry("xl/activeX/activeX1.bin"),
      ]),
    ).toEqual({ ok: false, code: "MACRO_NOT_ALLOWED" });
    expect(inspectOoxmlEntries("EXCEL", docx)).toEqual({
      ok: false,
      code: "TYPE_MISMATCH",
    });
    expect(
      inspectOoxmlEntries("WORD", [
        entry("[Content_Types].xml"),
        entry("word/document.xml", 10, 900_000),
      ]),
    ).toEqual({ ok: false, code: "TYPE_MISMATCH" });
    expect(
      inspectOoxmlEntries("WORD", [...docx, entry("../evil.xml")]),
    ).toEqual({ ok: false, code: "TYPE_MISMATCH" });
  });

  it("tên tệp an toàn và liên kết ngoài nhận diện nhà cung cấp", () => {
    expect(sanitizeFileName("..\u0000bai/1\\2.pdf")).toBe("bai_1_2.pdf");
    expect(sanitizeFileName("x".repeat(300))).toHaveLength(200);
    expect(
      detectExternalProvider("https://www.youtube.com/watch?v=dQw4w9WgXcQ"),
    ).toMatchObject({ provider: "YOUTUBE" });
    expect(
      detectExternalProvider(
        "https://youtube.com/playlist?list=PLx0sYbCqOb8TBPRdmBHs5Iftvv9TPboYG&si=x",
      ),
    ).toEqual({
      provider: "YOUTUBE",
      embedUrl:
        "https://www.youtube-nocookie.com/embed/videoseries?list=PLx0sYbCqOb8TBPRdmBHs5Iftvv9TPboYG",
    });
    // Danh sách Mix: nhúng video gốc.
    expect(
      detectExternalProvider(
        "https://youtube.com/playlist?list=RDzkXuRWHvz18&playnext=1&si=abc",
      ),
    ).toEqual({
      provider: "YOUTUBE",
      embedUrl: "https://www.youtube-nocookie.com/embed/zkXuRWHvz18",
    });
    expect(
      detectExternalProvider("https://youtube.com/playlist?list=<x>"),
    ).toMatchObject({ provider: "OTHER", embedUrl: null });
    expect(
      detectExternalProvider(
        "https://drive.google.com/file/d/1AbCdEfGhIjK_lmnop/view",
      ),
    ).toMatchObject({ provider: "DRIVE" });
  });
});

describe("cấu hình, mã và lỗi M04", () => {
  it("mặc định nằm trong biên an toàn", () => {
    for (const key of Object.keys(M04_SETTING_DEFAULTS) as M04SettingKey[]) {
      const [min, max] = M04_SETTING_BOUNDS[key];
      expect(M04_SETTING_DEFAULTS[key]).toBeGreaterThanOrEqual(min);
      expect(M04_SETTING_DEFAULTS[key]).toBeLessThanOrEqual(max);
    }
  });

  it("mã nhật ký NK001…", () => {
    expect(formatJournalCode(1)).toBe("NK001");
    expect(formatJournalCode(1234)).toBe("NK1234");
  });

  it("mọi mã lỗi M04 có bản dịch vi/en/zh-CN", () => {
    for (const locale of ["vi", "en", "zh-CN"] as const)
      for (const code of m04ErrorCodes)
        expect(Object.keys(messages[locale])).toContain(`err_${code}`);
  });
});

describe("chế độ đọc của học viên (khớp m04_member_access)", () => {
  const active = { userActive: true, workspaceActive: true };
  it.each([
    ["ACTIVE", null, active, "LIVE"],
    ["PAUSED", null, active, "LIVE"],
    ["COMPLETED", "MATERIALS_AND_RESULTS", active, "SNAPSHOT"],
    ["COMPLETED", "RESULTS_ONLY", active, "NONE"],
    ["WITHDRAWN", null, active, "NONE"],
    ["TRANSFERRED", null, active, "NONE"],
    ["ACTIVE", null, { userActive: true, workspaceActive: false }, "NONE"],
    ["ACTIVE", null, { userActive: false, workspaceActive: true }, "NONE"],
  ] as const)("%s + %s → %s", (status, mode, flags, expected) => {
    expect(
      memberAccessMode({
        membershipStatus: status,
        completionMode: mode,
        ...flags,
      }),
    ).toBe(expected);
  });
});
