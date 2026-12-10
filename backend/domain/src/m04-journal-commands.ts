/** Lệnh Nhật ký thuộc nhánh M04 journal; nội dung dùng schema chung của nền. */
import { z } from "zod";
import { JOURNAL_LIMITS } from "./m04-journal";

export const journalIdSchema = z.string().min(1);
export const journalCreateSchema = z
  .object({
    templateId: z.string().min(1).optional(),
    sourceJournalId: z.string().min(1).optional(),
  })
  .refine((value) => !(value.templateId && value.sourceJournalId));
export const journalAttachmentSchema = z.object({
  kind: z.enum(["DOCUMENT", "VOCAB_AUDIO"]),
  versionId: z.string().min(1),
  caption: z.string().max(200).nullish(),
  position: z.number().int().min(0).default(0),
  vocabKey: z.string().max(40).nullish(),
});
export const journalDraftCommandSchema = z.object({
  expectedVersion: z.number().int().min(0),
  /** Chỉ dùng sau khi người dùng xác nhận và tải version mới nhất; vẫn so khớp expectedVersion. */
  forkDraft: z.boolean().default(false),
  draft: z.unknown(),
  attachments: z
    .array(journalAttachmentSchema)
    .max(JOURNAL_LIMITS.attachmentsMax)
    .default([]),
  correctionReason: z.string().trim().max(1000).optional(),
});
export const journalPublishSchema = z.object({
  expectedVersion: z.number().int().min(0),
  confirmShareVersionIds: z.array(z.string().min(1)).default([]),
  notify: z.boolean().default(true),
  changeNote: z.string().trim().max(1000).optional(),
  correctionReason: z.string().trim().max(1000).optional(),
});
export const journalScheduleSchema = journalPublishSchema.extend({
  scheduledPublishAt: z.iso.datetime({ offset: true }),
});
export const journalUnpublishSchema = z.object({
  expectedVersion: z.number().int().min(0),
  reason: z.string().trim().min(1).max(1000),
});
export const journalNoteSchema = z.object({
  expectedVersion: z.number().int().min(0),
  evaluation: z.string().max(5000).nullish(),
  uncovered: z.string().max(5000).nullish(),
  difficulty: z.string().max(5000).nullish(),
  improvement: z.string().max(5000).nullish(),
  nextPlan: z.string().max(5000).nullish(),
  other: z.string().max(10000).nullish(),
  objectiveStatus: z.enum(["NOT_ASSESSED", "DONE", "PARTIAL", "NOT_DONE"]),
});
