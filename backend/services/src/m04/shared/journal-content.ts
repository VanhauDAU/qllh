/**
 * Nội dung nhật ký phía server (hợp đồng mục 4 của m04-phan-cong.md). Phần
 * thuần (schema, chuẩn hóa, trích văn bản) ở `@qllh/domain` (m04-journal.ts);
 * ở đây thêm kiểm tra khi đăng và ghi tập ảnh của một bản.
 */
import type { Prisma } from "@qllh/database";
import {
  collectImageIds,
  extractJournalSearchText,
  grammarItemSchema,
  journalContentProblems,
  measureJournalLimits,
  normalizeJournalContent,
  vocabularyItemSchema,
  type JournalDoc,
  type JournalDraft,
} from "@qllh/domain";
import { z } from "zod";
import { m04Error } from "./errors";

export {
  collectImageIds,
  normalizeJournalContent,
  parseJournalDraft,
  type JournalDraft,
} from "@qllh/domain";

export const extractSearchText = extractJournalSearchText;
export const measureLimits = measureJournalLimits;

/**
 * Khi đăng (8.11 bước 1): nội dung phải sạch tuyệt đối và đủ điều kiện tối
 * thiểu. Lỗi → `JOURNAL_NOT_PUBLISHABLE` với danh sách lý do.
 */
export function assertPublishableContent(
  draft: JournalDraft,
  options: { hasAttachments: boolean },
) {
  const reasons = journalContentProblems(draft, options.hasAttachments);
  if (reasons.length) throw m04Error("JOURNAL_NOT_PUBLISHABLE", { reasons });
}

type RevisionRow = {
  title: string;
  summary: string | null;
  objectives: string | null;
  body: Prisma.JsonValue;
  keyPoints: string | null;
  review: string | null;
  vocabulary: Prisma.JsonValue;
  grammar: Prisma.JsonValue;
};

/** Hàng `JournalRevision` → bản nội dung (đã chuẩn hóa lúc lưu nên ổn định). */
export function revisionToDraft(row: RevisionRow): JournalDraft {
  return {
    title: row.title,
    summary: row.summary,
    objectives: row.objectives,
    body: row.body as JournalDoc,
    keyPoints: row.keyPoints,
    review: row.review,
    vocabulary: z.array(vocabularyItemSchema).parse(row.vocabulary ?? []),
    grammar: z.array(grammarItemSchema).parse(row.grammar ?? []),
  };
}

/**
 * Ghi lại tập ảnh mà một bản (nháp) đang dùng (`JournalRevisionImage`). Ảnh
 * phải thuộc chính nhật ký (M04-D11), nếu không thì `JOURNAL_CONTENT_INVALID`.
 * Worker chỉ đọc bảng này để đánh dấu ảnh mồ côi.
 */
export async function syncRevisionImages(
  tx: Prisma.TransactionClient,
  input: {
    workspaceId: string;
    journalId: string;
    revisionId: string;
    body: JournalDoc;
  },
) {
  const imageIds = collectImageIds(input.body);
  if (imageIds.length) {
    const owned = await tx.journalImage.findMany({
      where: {
        workspaceId: input.workspaceId,
        journalId: input.journalId,
        id: { in: imageIds },
      },
      select: { id: true },
    });
    if (owned.length !== imageIds.length)
      throw m04Error("JOURNAL_CONTENT_INVALID", {
        reason: "IMAGE_NOT_IN_JOURNAL",
      });
  }
  await tx.journalRevisionImage.deleteMany({
    where: {
      workspaceId: input.workspaceId,
      revisionId: input.revisionId,
      imageId: { notIn: imageIds },
    },
  });
  if (imageIds.length)
    await tx.journalRevisionImage.createMany({
      data: imageIds.map((imageId) => ({
        workspaceId: input.workspaceId,
        revisionId: input.revisionId,
        imageId,
      })),
      skipDuplicates: true,
    });
  return imageIds;
}

/** Chuẩn hóa nhanh (dùng khi sao chép nội dung giữa nhật ký/mẫu). */
export function normalizeBody(raw: unknown) {
  return normalizeJournalContent(raw).content;
}
