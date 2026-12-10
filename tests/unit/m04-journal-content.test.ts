import { describe, expect, it } from "vitest";
import {
  EMPTY_JOURNAL_DOC,
  collectImageIds,
  extractJournalSearchText,
  isCleanJournalContent,
  sameJsonValue,
  journalContentProblems,
  normalizeJournalContent,
  parseJournalDraft,
  safeLinkHref,
  type JournalDoc,
} from "@qllh/domain";

const text = (value: string, marks?: unknown[]) => ({
  type: "text",
  text: value,
  ...(marks ? { marks } : {}),
});
const doc = (...content: unknown[]) => ({ type: "doc", content });
const paragraph = (...content: unknown[]) => ({ type: "paragraph", content });

describe("chuẩn hóa nội dung nhật ký (JOURNAL-012, S15-A)", () => {
  it("giữ nguyên tài liệu hợp lệ và chuẩn hóa là idempotent", () => {
    const raw = doc(
      { type: "heading", attrs: { level: 2 }, content: [text("Bài 3")] },
      paragraph(
        text("你好", [
          { type: "bold" },
          { type: "textStyle", attrs: { color: "red" } },
        ]),
        text(" nǐ hǎo", [{ type: "highlight", attrs: { color: "yellow" } }]),
      ),
      {
        type: "bulletList",
        content: [{ type: "listItem", content: [paragraph(text("Chào hỏi"))] }],
      },
      { type: "image", attrs: { imageId: "img00001", alt: "Bảng" } },
    );
    const once = normalizeJournalContent(raw);
    expect(once.removed).toEqual([]);
    expect(normalizeJournalContent(once.content).content).toEqual(once.content);
    expect(isCleanJournalContent(once.content)).toBe(true);
    expect(collectImageIds(once.content)).toEqual(["img00001"]);
  });

  it("bỏ script/iframe/thuộc tính lạ và ảnh ngoài; giữ chữ bên trong", () => {
    const { content, removed } = normalizeJournalContent(
      doc(
        { type: "script", content: [text("alert(1)")] },
        { type: "iframe", attrs: { src: "https://evil.example" } },
        paragraph(
          text("Bấm", [
            { type: "link", attrs: { href: "javascript:alert(1)" } },
          ]),
          text(" đây", [
            { type: "textStyle", attrs: { color: "#ff0000", onclick: "x" } },
          ]),
        ),
        { type: "image", attrs: { src: "https://tracker.example/p.png" } },
        {
          type: "paragraph",
          attrs: { style: "position:fixed" },
          content: [text("ok")],
        },
      ),
    );
    const json = JSON.stringify(content);
    expect(json).not.toMatch(
      /javascript:|onclick|tracker|iframe|script|position:fixed|#ff0000/,
    );
    expect(json).toContain("Bấm");
    expect(removed).toContain("externalImage");
    expect(removed.length).toBeGreaterThan(1);
    expect(isCleanJournalContent(content)).toBe(true);
  });

  it("nội dung sạch vẫn sạch khi khóa bị sắp lại (đọc từ jsonb)", () => {
    const { content } = normalizeJournalContent(
      doc({
        type: "paragraph",
        content: [{ type: "text", text: "你好", marks: [{ type: "bold" }] }],
      }),
    );
    const reorder = (value: unknown): unknown =>
      Array.isArray(value)
        ? value.map(reorder)
        : value && typeof value === "object"
          ? Object.fromEntries(
              Object.entries(value)
                .reverse()
                .map(([key, item]) => [key, reorder(item)]),
            )
          : value;
    const fromDb = reorder(content);
    expect(JSON.stringify(fromDb)).not.toBe(JSON.stringify(content));
    expect(isCleanJournalContent(fromDb)).toBe(true);
    expect(sameJsonValue({ a: 1, b: [1, 2] }, { b: [1, 2], a: 1 })).toBe(true);
    expect(sameJsonValue({ a: 1 }, { a: 1, b: 2 })).toBe(false);
    expect(sameJsonValue([1, 2], [2, 1])).toBe(false);
  });

  it("chỉ cho liên kết https/mailto", () => {
    expect(safeLinkHref("https://example.com/a")).toBe("https://example.com/a");
    expect(safeLinkHref("mailto:gv@example.com")).toBe("mailto:gv@example.com");
    for (const href of [
      "javascript:alert(1)",
      "data:text/html,x",
      "http://x.example",
      "//x.example",
      " JaVaScRiPt:alert(1)",
    ])
      expect(safeLinkHref(href)).toBeNull();
  });

  it("đầu vào rác vẫn ra tài liệu hợp lệ", () => {
    for (const raw of [
      null,
      undefined,
      42,
      "chuỗi",
      [],
      { type: "doc" },
      { type: "doc", content: "x" },
    ])
      expect(normalizeJournalContent(raw).content.type).toBe("doc");
  });
});

describe("bản nháp nhật ký", () => {
  const base = {
    title: " Bài 3 ",
    body: doc(paragraph(text("Học chào hỏi"))),
    vocabulary: [
      { key: "v1", hanzi: "你好", pinyin: "nǐ hǎo", meaning: "xin chào" },
    ],
  };

  it("parse + chuẩn hóa; văn bản tìm kiếm bỏ dấu, giữ chữ Hán", () => {
    const parsed = parseJournalDraft(base);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.draft.title).toBe("Bài 3");
    expect(parsed.issues).toEqual([]);
    const search = extractJournalSearchText(parsed.draft);
    expect(search).toContain("你好");
    expect(search).toContain("chao hoi");
    expect(search).toContain("ni hao");
  });

  it("khóa từ vựng/ngữ pháp trùng là lỗi giới hạn", () => {
    const parsed = parseJournalDraft({
      ...base,
      grammar: [{ key: "v1", title: "了" }],
    });
    expect(parsed.ok && parsed.issues).toContain("DUPLICATE_KEY");
  });

  it("đăng cần tiêu đề và nội dung", () => {
    const parsed = parseJournalDraft({ title: "", body: EMPTY_JOURNAL_DOC });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(journalContentProblems(parsed.draft, false)).toEqual(
      expect.arrayContaining(["TITLE_REQUIRED", "CONTENT_REQUIRED"]),
    );
    const withAttachment = journalContentProblems(
      { ...parsed.draft, title: "Bài 4" },
      true,
    );
    expect(withAttachment).toEqual([]);
    const dirty = {
      ...parsed.draft,
      title: "Bài 5",
      body: doc({ type: "script" }) as unknown as JournalDoc,
    };
    expect(journalContentProblems(dirty, true)).toContain("CONTENT_UNCLEAN");
  });
});
