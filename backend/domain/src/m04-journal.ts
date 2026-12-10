/**
 * Nội dung nhật ký buổi học (thiết kế M04 mục 5.3, 8.10; M04-D09; ADR 0007
 * quyết định 7). Nội dung lớp lưu dạng JSON tài liệu ProseMirror theo
 * allowlist dưới đây — không lưu và không render HTML. Hàm ở đây thuần, dùng
 * chung cho server (kiểm tra khi lưu/đăng) và trình duyệt (renderer, editor).
 * Thuộc phần nền — cần node/mark mới thì yêu cầu theo m04-phan-cong.md mục 7.
 */
import { z } from "zod";
import { toSearchText } from "./constants";

// ---------------------------------------------------------------------------
// Bảng màu, cỡ chữ, giới hạn (S15-A/C)
// ---------------------------------------------------------------------------

/** Màu chữ/nền là token của design system, không phải mã màu tự do (JOURNAL-011). */
export const journalColors = [
  "gray",
  "red",
  "orange",
  "yellow",
  "green",
  "teal",
  "blue",
  "purple",
  "pink",
] as const;
export type JournalColor = (typeof journalColors)[number];

export const journalFontSizes = ["sm", "lg", "xl"] as const;
export type JournalFontSize = (typeof journalFontSizes)[number];

export const JOURNAL_LIMITS = {
  titleMax: 150,
  summaryMax: 1000,
  objectivesMax: 3000,
  /** Văn bản trích từ nội dung chính. */
  bodyTextMax: 50_000,
  /** JSON nội dung chính (byte UTF-8). */
  bodyJsonBytesMax: 1_000_000,
  sectionMax: 5000,
  vocabularyMax: 200,
  grammarMax: 50,
  grammarExamplesMax: 5,
  imagesMax: 20,
  attachmentsMax: 20,
  linksMax: 10,
  linkHrefMax: 2048,
  changeNoteMax: 1000,
  privateNoteMax: 5000,
  privateNoteOtherMax: 10_000,
  templateNameMax: 100,
  templatesMax: 50,
  /** Độ sâu lồng node tối đa (danh sách trong bảng trong trích dẫn…). */
  depthMax: 12,
  tableCellSpanMax: 10,
} as const;

// ---------------------------------------------------------------------------
// Kiểu nội dung
// ---------------------------------------------------------------------------

export type JournalMark =
  | { type: "bold" | "italic" | "underline" | "strike" }
  | { type: "link"; attrs: { href: string } }
  | {
      type: "textStyle";
      attrs: { color?: JournalColor; fontSize?: JournalFontSize };
    }
  | { type: "highlight"; attrs: { color: JournalColor } };

export type JournalTextNode = {
  type: "text";
  text: string;
  marks?: JournalMark[];
};

export type JournalNode =
  | { type: "doc"; content: JournalNode[] }
  | { type: "paragraph"; content?: JournalNode[] }
  | { type: "heading"; attrs: { level: 2 | 3 | 4 }; content?: JournalNode[] }
  | { type: "bulletList"; content: JournalNode[] }
  | { type: "orderedList"; attrs?: { start: number }; content: JournalNode[] }
  | { type: "listItem"; content: JournalNode[] }
  | { type: "blockquote"; content: JournalNode[] }
  | { type: "horizontalRule" }
  | { type: "table"; content: JournalNode[] }
  | { type: "tableRow"; content: JournalNode[] }
  | {
      type: "tableHeader" | "tableCell";
      attrs?: { colspan: number; rowspan: number };
      content: JournalNode[];
    }
  | { type: "image"; attrs: { imageId: string; alt?: string } }
  | { type: "hardBreak" }
  | JournalTextNode;

export type JournalDoc = { type: "doc"; content: JournalNode[] };

export const EMPTY_JOURNAL_DOC: JournalDoc = {
  type: "doc",
  content: [{ type: "paragraph" }],
};

const BLOCK_TYPES = new Set([
  "paragraph",
  "heading",
  "bulletList",
  "orderedList",
  "blockquote",
  "horizontalRule",
  "table",
  "image",
]);
const INLINE_TYPES = new Set(["text", "hardBreak"]);
const SIMPLE_MARKS = new Set(["bold", "italic", "underline", "strike"]);

// ---------------------------------------------------------------------------
// Chuẩn hóa (bỏ phần lạ) — dùng khi lưu nháp; khi đăng phải không còn gì bị bỏ
// ---------------------------------------------------------------------------

type Raw = Record<string, unknown>;

function isRecord(value: unknown): value is Raw {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Chỉ `https:` và `mailto:` (JOURNAL-011); trả null nếu không an toàn. */
export function safeLinkHref(value: unknown) {
  if (typeof value !== "string") return null;
  const href = value.trim();
  if (!href || href.length > JOURNAL_LIMITS.linkHrefMax) return null;
  // eslint-disable-next-line no-control-regex
  if (/[\u0000- \u007f]/.test(href.replace(/ /g, ""))) return null;
  try {
    const url = new URL(href);
    if (url.protocol === "https:" && url.hostname) return url.toString();
    if (url.protocol === "mailto:" && url.pathname.includes("@"))
      return url.toString();
  } catch {
    return null;
  }
  return null;
}

function pick<T extends string>(value: unknown, allowed: readonly T[]) {
  return typeof value === "string" &&
    (allowed as readonly string[]).includes(value)
    ? (value as T)
    : undefined;
}

function intIn(value: unknown, min: number, max: number, fallback: number) {
  return typeof value === "number" && Number.isInteger(value)
    ? Math.min(max, Math.max(min, value))
    : fallback;
}

/** Bỏ ký tự điều khiển trong văn bản (giữ tab/xuống dòng). */
function cleanText(value: string) {
  return (
    value
      .normalize("NFC")
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
  );
}

class Normalizer {
  removed = new Set<string>();

  note(reason: string) {
    this.removed.add(reason);
  }

  marks(raw: unknown): JournalMark[] | undefined {
    if (raw === undefined) return undefined;
    if (!Array.isArray(raw)) {
      this.note("marks");
      return undefined;
    }
    const result: JournalMark[] = [];
    const seen = new Set<string>();
    for (const item of raw) {
      if (!isRecord(item) || typeof item.type !== "string") {
        this.note("mark");
        continue;
      }
      const attrs = isRecord(item.attrs) ? item.attrs : {};
      let mark: JournalMark | null = null;
      if (SIMPLE_MARKS.has(item.type))
        mark = {
          type: item.type as "bold" | "italic" | "underline" | "strike",
        };
      else if (item.type === "link") {
        const href = safeLinkHref(attrs.href);
        if (href) mark = { type: "link", attrs: { href } };
        else this.note("link");
        if (!href) continue;
      } else if (item.type === "textStyle") {
        const color = pick(attrs.color, journalColors);
        const fontSize = pick(attrs.fontSize, journalFontSizes);
        if (attrs.color != null && !color) this.note("color");
        if (attrs.fontSize != null && !fontSize) this.note("fontSize");
        if (color || fontSize)
          mark = {
            type: "textStyle",
            attrs: {
              ...(color ? { color } : {}),
              ...(fontSize ? { fontSize } : {}),
            },
          };
        else continue;
      } else if (item.type === "highlight") {
        const color = pick(attrs.color, journalColors);
        if (color) mark = { type: "highlight", attrs: { color } };
        else {
          this.note("highlight");
          continue;
        }
      } else {
        this.note(`mark:${item.type}`);
        continue;
      }
      if (mark && !seen.has(mark.type)) {
        seen.add(mark.type);
        result.push(mark);
      }
    }
    return result.length ? result : undefined;
  }

  inline(raw: unknown, depth: number): JournalNode[] {
    if (!isRecord(raw) || typeof raw.type !== "string") {
      this.note("node");
      return [];
    }
    if (raw.type === "text") {
      const text = typeof raw.text === "string" ? cleanText(raw.text) : "";
      if (!text) return [];
      const marks = this.marks(raw.marks);
      return [{ type: "text", text, ...(marks ? { marks } : {}) }];
    }
    if (raw.type === "hardBreak") return [{ type: "hardBreak" }];
    // Node khối nằm trong dòng: lấy phần chữ bên trong.
    this.note(`node:${raw.type}`);
    return this.inlineChildren(raw.content, depth + 1);
  }

  inlineChildren(raw: unknown, depth: number): JournalNode[] {
    if (raw === undefined) return [];
    if (!Array.isArray(raw) || depth > JOURNAL_LIMITS.depthMax) {
      this.note("content");
      return [];
    }
    return raw.flatMap((child) => this.inline(child, depth));
  }

  /** Danh sách khối; chữ rời được gói vào đoạn văn. */
  blocks(raw: unknown, depth: number): JournalNode[] {
    if (raw === undefined) return [];
    if (!Array.isArray(raw) || depth > JOURNAL_LIMITS.depthMax) {
      this.note("content");
      return [];
    }
    const result: JournalNode[] = [];
    let pendingInline: JournalNode[] = [];
    const flush = () => {
      if (pendingInline.length)
        result.push({ type: "paragraph", content: pendingInline });
      pendingInline = [];
    };
    for (const child of raw) {
      if (
        isRecord(child) &&
        typeof child.type === "string" &&
        INLINE_TYPES.has(child.type)
      ) {
        pendingInline.push(...this.inline(child, depth));
        continue;
      }
      flush();
      result.push(...this.block(child, depth));
    }
    flush();
    return result;
  }

  block(raw: unknown, depth: number): JournalNode[] {
    if (!isRecord(raw) || typeof raw.type !== "string") {
      this.note("node");
      return [];
    }
    const attrs = isRecord(raw.attrs) ? raw.attrs : {};
    switch (raw.type) {
      case "paragraph": {
        const content = this.inlineChildren(raw.content, depth + 1);
        return [
          content.length
            ? { type: "paragraph", content }
            : { type: "paragraph" },
        ];
      }
      case "heading": {
        const rawLevel = typeof attrs.level === "number" ? attrs.level : 2;
        if (rawLevel < 2 || rawLevel > 4) this.note("headingLevel");
        const level = intIn(rawLevel, 2, 4, 2) as 2 | 3 | 4;
        const content = this.inlineChildren(raw.content, depth + 1);
        return [
          {
            type: "heading",
            attrs: { level },
            ...(content.length ? { content } : {}),
          },
        ];
      }
      case "bulletList":
      case "orderedList": {
        const items = this.listItems(raw.content, depth + 1);
        if (!items.length) return [];
        if (raw.type === "bulletList")
          return [{ type: "bulletList", content: items }];
        const start = intIn(attrs.start, 1, 100_000, 1);
        return [
          {
            type: "orderedList",
            ...(start !== 1 ? { attrs: { start } } : {}),
            content: items,
          },
        ];
      }
      case "listItem": {
        // listItem rời ngoài danh sách: gói vào bulletList.
        const items = this.listItems([raw], depth);
        return items.length ? [{ type: "bulletList", content: items }] : [];
      }
      case "blockquote": {
        const content = this.blocks(raw.content, depth + 1);
        return [
          {
            type: "blockquote",
            content: content.length ? content : [{ type: "paragraph" }],
          },
        ];
      }
      case "horizontalRule":
        return [{ type: "horizontalRule" }];
      case "table": {
        const rows = this.tableRows(raw.content, depth + 1);
        return rows.length ? [{ type: "table", content: rows }] : [];
      }
      case "image": {
        const imageId =
          typeof attrs.imageId === "string" ? attrs.imageId.trim() : "";
        if (!/^[a-z0-9]{8,40}$/i.test(imageId)) {
          // Ảnh từ URL ngoài (src) hoặc thiếu ID: không tự tải (8.10).
          this.note("externalImage");
          return [];
        }
        const alt =
          typeof attrs.alt === "string"
            ? cleanText(attrs.alt).trim().slice(0, 200)
            : "";
        return [{ type: "image", attrs: { imageId, ...(alt ? { alt } : {}) } }];
      }
      default:
        if (BLOCK_TYPES.has(raw.type)) return [];
        // Node lạ (dán từ Word/web): giữ phần chữ, bỏ khung.
        this.note(`node:${raw.type}`);
        return this.blocks(raw.content, depth + 1);
    }
  }

  listItems(raw: unknown, depth: number): JournalNode[] {
    if (!Array.isArray(raw) || depth > JOURNAL_LIMITS.depthMax) {
      if (raw !== undefined) this.note("content");
      return [];
    }
    const items: JournalNode[] = [];
    for (const child of raw) {
      if (isRecord(child) && child.type === "listItem") {
        const content = this.blocks(child.content, depth + 1);
        items.push({
          type: "listItem",
          content: content.length ? content : [{ type: "paragraph" }],
        });
      } else {
        this.note("listChild");
        const content = this.blocks([child], depth + 1);
        if (content.length) items.push({ type: "listItem", content });
      }
    }
    return items;
  }

  tableRows(raw: unknown, depth: number): JournalNode[] {
    if (!Array.isArray(raw) || depth > JOURNAL_LIMITS.depthMax) {
      if (raw !== undefined) this.note("content");
      return [];
    }
    const rows: JournalNode[] = [];
    for (const row of raw) {
      if (
        !isRecord(row) ||
        row.type !== "tableRow" ||
        !Array.isArray(row.content)
      ) {
        this.note("tableRow");
        continue;
      }
      const cells: JournalNode[] = [];
      for (const cell of row.content) {
        if (
          !isRecord(cell) ||
          (cell.type !== "tableCell" && cell.type !== "tableHeader")
        ) {
          this.note("tableCell");
          continue;
        }
        const cellAttrs = isRecord(cell.attrs) ? cell.attrs : {};
        const colspan = intIn(
          cellAttrs.colspan,
          1,
          JOURNAL_LIMITS.tableCellSpanMax,
          1,
        );
        const rowspan = intIn(
          cellAttrs.rowspan,
          1,
          JOURNAL_LIMITS.tableCellSpanMax,
          1,
        );
        const content = this.blocks(cell.content, depth + 2);
        cells.push({
          type: cell.type,
          ...(colspan !== 1 || rowspan !== 1
            ? { attrs: { colspan, rowspan } }
            : {}),
          content: content.length ? content : [{ type: "paragraph" }],
        });
      }
      if (cells.length) rows.push({ type: "tableRow", content: cells });
    }
    return rows;
  }
}

export type NormalizedJournalContent = {
  content: JournalDoc;
  /** Lý do đã bỏ (không chứa nội dung người dùng), để hiện "Đã bỏ định dạng không hỗ trợ". */
  removed: string[];
};

/** Chuẩn hóa JSON bất kỳ thành tài liệu theo allowlist (lưu nháp, JOURNAL-012). */
export function normalizeJournalContent(
  raw: unknown,
): NormalizedJournalContent {
  const normalizer = new Normalizer();
  let content: JournalNode[] = [];
  if (isRecord(raw) && raw.type === "doc")
    content = normalizer.blocks(raw.content, 1);
  else if (raw !== undefined && raw !== null) {
    normalizer.note("doc");
    content = normalizer.blocks(Array.isArray(raw) ? raw : [raw], 1);
  }
  if (!content.length) content = [{ type: "paragraph" }];
  return {
    content: { type: "doc", content },
    removed: [...normalizer.removed].sort(),
  };
}

/** Nội dung đã sạch tuyệt đối (khi đăng): chuẩn hóa không bỏ gì và giống hệt đầu vào. */
/**
 * So sánh JSON theo cấu trúc, bỏ qua thứ tự khóa: PostgreSQL `jsonb` sắp lại
 * khóa đối tượng nên `JSON.stringify` của bản đọc từ DB khác bản gốc.
 */
export function sameJsonValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length)
      return false;
    return a.every((item, index) => sameJsonValue(item, b[index]));
  }
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  // Khóa mang `undefined` không có trong JSON nên coi như vắng mặt.
  const keys = (value: Record<string, unknown>) =>
    Object.keys(value).filter((key) => value[key] !== undefined);
  const leftKeys = keys(left);
  if (leftKeys.length !== keys(right).length) return false;
  return leftKeys.every(
    (key) =>
      Object.prototype.hasOwnProperty.call(right, key) &&
      sameJsonValue(left[key], right[key]),
  );
}

export function isCleanJournalContent(raw: unknown) {
  const { content, removed } = normalizeJournalContent(raw);
  return removed.length === 0 && sameJsonValue(content, raw);
}

// ---------------------------------------------------------------------------
// Trích văn bản, ảnh, đo giới hạn
// ---------------------------------------------------------------------------

function walk(node: JournalNode, visit: (node: JournalNode) => void) {
  visit(node);
  if ("content" in node && Array.isArray(node.content))
    for (const child of node.content) walk(child, visit);
}

/** Văn bản thuần của nội dung chính (đoạn cách nhau bằng xuống dòng). */
export function journalPlainText(doc: JournalDoc) {
  const parts: string[] = [];
  walk(doc, (node) => {
    if (node.type === "text") parts.push(node.text);
    else if (node.type === "hardBreak") parts.push("\n");
    else if (BLOCK_TYPES.has(node.type) || node.type === "listItem")
      parts.push("\n");
  });
  return parts
    .join("")
    .replace(/\n{2,}/g, "\n")
    .trim();
}

/** ID `JournalImage` được tham chiếu trong nội dung (không trùng, theo thứ tự). */
export function collectImageIds(doc: JournalDoc) {
  const ids: string[] = [];
  walk(doc, (node) => {
    if (node.type === "image" && !ids.includes(node.attrs.imageId))
      ids.push(node.attrs.imageId);
  });
  return ids;
}

/** Số liên kết khác nhau trong nội dung. */
export function collectLinks(doc: JournalDoc) {
  const links = new Set<string>();
  walk(doc, (node) => {
    if (node.type === "text")
      for (const mark of node.marks ?? [])
        if (mark.type === "link") links.add(mark.attrs.href);
  });
  return [...links];
}

// ---------------------------------------------------------------------------
// Bản nhật ký (revision) và mẫu
// ---------------------------------------------------------------------------

const optionalText = (max: number) =>
  z
    .string()
    .max(max)
    .transform((value) => cleanText(value).trim())
    .nullish()
    .transform((value) => value || null);

export const vocabularyItemSchema = z.object({
  /** Khóa ổn định của dòng (client sinh) để gắn audio `VOCAB_AUDIO`. */
  key: z.string().regex(/^[a-zA-Z0-9_-]{1,40}$/),
  hanzi: z.string().trim().min(1).max(50),
  pinyin: optionalText(100),
  meaning: optionalText(300),
  partOfSpeech: optionalText(30),
  example: optionalText(500),
  exampleMeaning: optionalText(500),
});
export type VocabularyItem = z.infer<typeof vocabularyItemSchema>;

export const grammarItemSchema = z.object({
  key: z.string().regex(/^[a-zA-Z0-9_-]{1,40}$/),
  title: z.string().trim().min(1).max(150),
  structure: optionalText(300),
  explanation: optionalText(2000),
  examples: z
    .array(
      z.object({
        text: z.string().trim().min(1).max(300),
        meaning: optionalText(300),
      }),
    )
    .max(JOURNAL_LIMITS.grammarExamplesMax)
    .default([]),
});
export type GrammarItem = z.infer<typeof grammarItemSchema>;

/**
 * Phần nội dung lớp của một bản nhật ký (cũng là nội dung mẫu, JOURNAL-046).
 * `body` nhận JSON bất kỳ rồi chuẩn hóa — dùng `parseJournalDraft`.
 */
export const journalDraftSchema = z.object({
  title: z
    .string()
    .max(JOURNAL_LIMITS.titleMax)
    .transform((value) => cleanText(value).trim()),
  summary: optionalText(JOURNAL_LIMITS.summaryMax),
  objectives: optionalText(JOURNAL_LIMITS.objectivesMax),
  body: z.unknown(),
  keyPoints: optionalText(JOURNAL_LIMITS.sectionMax),
  review: optionalText(JOURNAL_LIMITS.sectionMax),
  vocabulary: z
    .array(vocabularyItemSchema)
    .max(JOURNAL_LIMITS.vocabularyMax)
    .default([]),
  grammar: z
    .array(grammarItemSchema)
    .max(JOURNAL_LIMITS.grammarMax)
    .default([]),
});
export type JournalDraftInput = z.input<typeof journalDraftSchema>;

export type JournalDraft = Omit<z.output<typeof journalDraftSchema>, "body"> & {
  body: JournalDoc;
};

export const JOURNAL_SCHEMA_VERSION = 1;

export type JournalLimitIssue =
  | "BODY_TOO_LONG"
  | "BODY_TOO_LARGE"
  | "TOO_MANY_IMAGES"
  | "TOO_MANY_LINKS"
  | "DUPLICATE_KEY";

/** Đo giới hạn S15-A/C trên nội dung đã chuẩn hóa. */
export function measureJournalLimits(draft: JournalDraft) {
  const issues: JournalLimitIssue[] = [];
  const bodyText = journalPlainText(draft.body);
  const jsonBytes = new TextEncoder().encode(JSON.stringify(draft.body)).length;
  const images = collectImageIds(draft.body);
  const links = collectLinks(draft.body);
  if (bodyText.length > JOURNAL_LIMITS.bodyTextMax)
    issues.push("BODY_TOO_LONG");
  if (jsonBytes > JOURNAL_LIMITS.bodyJsonBytesMax)
    issues.push("BODY_TOO_LARGE");
  if (images.length > JOURNAL_LIMITS.imagesMax) issues.push("TOO_MANY_IMAGES");
  if (links.length > JOURNAL_LIMITS.linksMax) issues.push("TOO_MANY_LINKS");
  const keys = [
    ...draft.vocabulary.map((item) => item.key),
    ...draft.grammar.map((item) => item.key),
  ];
  if (new Set(keys).size !== keys.length) issues.push("DUPLICATE_KEY");
  return { bodyText, jsonBytes, images, links, issues };
}

/** Văn bản tìm kiếm (bỏ dấu tiếng Việt/thanh Pinyin, giữ chữ Hán). */
export function extractJournalSearchText(draft: JournalDraft) {
  return toSearchText(
    draft.title,
    draft.summary,
    draft.objectives,
    journalPlainText(draft.body),
    draft.keyPoints,
    draft.review,
    ...draft.vocabulary.flatMap((item) => [
      item.hanzi,
      item.pinyin,
      item.meaning,
      item.example,
    ]),
    ...draft.grammar.flatMap((item) => [
      item.title,
      item.structure,
      item.explanation,
      ...item.examples.map((example) => example.text),
    ]),
  ).slice(0, 100_000);
}

export type ParsedJournalDraft =
  | {
      ok: true;
      draft: JournalDraft;
      removed: string[];
      issues: JournalLimitIssue[];
    }
  | { ok: false; error: z.ZodError };

/** Parse + chuẩn hóa bản nháp từ client (lưu nháp, tạo mẫu). */
export function parseJournalDraft(raw: unknown): ParsedJournalDraft {
  const parsed = journalDraftSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error };
  const { content, removed } = normalizeJournalContent(parsed.data.body);
  const draft: JournalDraft = { ...parsed.data, body: content };
  return {
    ok: true,
    draft,
    removed,
    issues: measureJournalLimits(draft).issues,
  };
}

/** Lý do không đăng được do nội dung (bổ sung cho điều kiện nghiệp vụ 8.11). */
export function journalContentProblems(
  draft: JournalDraft,
  hasAttachments: boolean,
) {
  const problems: Array<
    | "TITLE_REQUIRED"
    | "CONTENT_REQUIRED"
    | "CONTENT_UNCLEAN"
    | JournalLimitIssue
  > = [];
  if (!draft.title) problems.push("TITLE_REQUIRED");
  const hasContent =
    journalPlainText(draft.body).length > 0 ||
    collectImageIds(draft.body).length > 0 ||
    Boolean(
      draft.summary || draft.objectives || draft.keyPoints || draft.review,
    ) ||
    draft.vocabulary.length > 0 ||
    draft.grammar.length > 0 ||
    hasAttachments;
  if (!hasContent) problems.push("CONTENT_REQUIRED");
  if (!isCleanJournalContent(draft.body)) problems.push("CONTENT_UNCLEAN");
  problems.push(...measureJournalLimits(draft).issues);
  return problems;
}

export const journalObjectiveStatuses = [
  "NOT_ASSESSED",
  "DONE",
  "PARTIAL",
  "NOT_DONE",
] as const;
export type JournalObjectiveStatus = (typeof journalObjectiveStatuses)[number];

/** Ghi chú riêng (JOURNAL-032/048): không bao giờ vào DTO học viên. */
export const journalPrivateNoteSchema = z.object({
  evaluation: optionalText(JOURNAL_LIMITS.privateNoteMax),
  uncovered: optionalText(JOURNAL_LIMITS.privateNoteMax),
  difficulty: optionalText(JOURNAL_LIMITS.privateNoteMax),
  improvement: optionalText(JOURNAL_LIMITS.privateNoteMax),
  nextPlan: optionalText(JOURNAL_LIMITS.privateNoteMax),
  other: optionalText(JOURNAL_LIMITS.privateNoteOtherMax),
  objectiveStatus: z.enum(journalObjectiveStatuses).default("NOT_ASSESSED"),
});
export type JournalPrivateNoteInput = z.input<typeof journalPrivateNoteSchema>;
