/** Lệnh soạn, giao và quản lý bài tập (M05-02, thiết kế mục 8.1–8.8, 11). */
import { z } from "zod";
import { quizSchema } from "./m05-quiz";
import { gradeModes, hasTwoDecimals, MAX_SCORE_CEILING } from "./m05-grade";
import { assignmentStages } from "./m05-assignment-rules";
import {
  assignmentKinds,
  assignmentScopes,
  M05_LIMITS,
  m05IdSchema,
  m05LinkSchema,
  m05ReasonSchema,
  M05_SETTING_BOUNDS,
  plainText,
  submissionForms,
} from "./m05";

const version = z.number().int().min(0);
const when = z.coerce.date();
const nullableWhen = when.nullable();
const unique = <T>(items: T[]) => new Set(items).size === items.length;

/**
 * Định danh bản nháp đề do máy chủ trả về cùng `version`. Số phiên bản của bản
 * sửa đề bắt đầu lại từ đầu mỗi khi có bản sửa mới, nên phải gửi kèm giá trị này
 * để lệnh của bản cũ không chạm bản mới (Audit 06, EXT-01). Thiếu thì máy chủ
 * coi là lệch phiên bản.
 */
const draftToken = z.string().max(200).optional();

/** ID phiên bản tài liệu có thể dài hơn cuid (kho M04). */
const versionId = z.string().min(1).max(64);

const gradeFields = {
  gradeMode: z.enum(gradeModes),
  maxScore: z
    .number()
    .positive()
    .max(MAX_SCORE_CEILING)
    .refine(hasTwoDecimals, "MAX_TWO_DECIMALS")
    .nullable(),
};
const gradeMatches = (value: {
  gradeMode: (typeof gradeModes)[number];
  maxScore: number | null;
}) => (value.gradeMode === "NUMERIC") === (value.maxScore !== null);

/** Phần đề: nằm trong bản đề, bất biến sau khi công bố. */
const contentFields = {
  quiz: quizSchema.nullable().optional(),
  title: plainText(M05_LIMITS.titleMax).transform((value) =>
    value.replace(/\s*\n\s*/g, " "),
  ),
  body: plainText(M05_SETTING_BOUNDS["assignment.max_body_chars"][1]),
  links: z
    .array(m05LinkSchema)
    .max(M05_SETTING_BOUNDS["assignment.max_links"][1]),
  attachments: z
    .array(
      z.object({
        versionId,
        caption: z
          .string()
          .trim()
          .max(M05_LIMITS.attachmentCaptionMax)
          .default(""),
      }),
    )
    .max(M05_SETTING_BOUNDS["assignment.max_files"][1])
    .refine((rows) => unique(rows.map((row) => row.versionId)), "DUPLICATE"),
  ...gradeFields,
};

const allowedForms = z.array(z.enum(submissionForms)).max(3).refine(unique);

/** Phần giao bài: sửa tự do khi còn nháp, sau khi công bố đi từng lệnh riêng. */
const settingFields = {
  kind: z.enum(assignmentKinds),
  scope: z.enum(assignmentScopes),
  membershipIds: z.array(m05IdSchema).max(500).refine(unique),
  lessonId: m05IdSchema.nullable(),
  allowedForms,
  dueAt: nullableWhen,
  allowLate: z.boolean(),
  notifyOnPublish: z.boolean(),
};

export const assignmentCreateSchema = z.object({
  classId: m05IdSchema,
  lessonId: m05IdSchema.nullish(),
});

export const assignmentDraftSchema = z
  .object({
    expectedVersion: version,
    draftToken,
    ...contentFields,
    ...settingFields,
  })
  .refine(gradeMatches, { path: ["maxScore"], message: "GRADE_SCALE_INVALID" });
export type AssignmentDraftInput = z.output<typeof assignmentDraftSchema>;

/** Sửa đề của bài đã công bố: chỉ phần đề. */
export const assignmentRevisionDraftSchema = z
  .object({ expectedVersion: version, draftToken, ...contentFields })
  .refine(gradeMatches, { path: ["maxScore"], message: "GRADE_SCALE_INVALID" });
export type AssignmentContentInput = z.output<
  typeof assignmentRevisionDraftSchema
>;

export const assignmentVersionSchema = z.object({ expectedVersion: version });

export const assignmentDiscardSchema = z.object({
  expectedVersion: version,
  draftToken,
});

export const assignmentReleaseCommandSchema = z.object({
  expectedVersion: version,
  draftToken: draftToken.unwrap(),
  releaseId: m05IdSchema.nullable(),
});

export const assignmentDeleteSchema = assignmentVersionSchema.extend({
  draftToken,
  releaseId: m05IdSchema.nullable().optional(),
});

export const assignmentScheduleSchema = assignmentReleaseCommandSchema.extend({
  publishAt: when,
});

export const assignmentPublishSchema = assignmentVersionSchema.extend({
  draftToken,
  releaseId: m05IdSchema.nullable().optional(),
  source: z.enum(["DRAFT", "SCHEDULED"]).optional(),
});

export const assignmentReviseSchema = z
  .object({
    expectedVersion: version,
    draftToken,
    changeKind: z.enum(["MINOR", "MAJOR"]),
    changeNote: plainText(M05_LIMITS.changeNoteMax)
      .transform((value) => value.trim())
      .default(""),
    /** Chỉ khi đổi yêu cầu: giữ hạn, hạn mới cả lớp, hoặc riêng người đã nộp. */
    due: z
      .discriminatedUnion("mode", [
        z.object({ mode: z.literal("KEEP") }),
        z.object({ mode: z.literal("CLASS"), dueAt: nullableWhen }),
        z.object({ mode: z.literal("SUBMITTED"), dueAt: when }),
      ])
      .default({ mode: "KEEP" }),
  })
  .refine((value) => value.changeKind === "MINOR" || value.changeNote, {
    path: ["changeNote"],
    message: "CHANGE_NOTE_REQUIRED",
  })
  .refine((value) => value.changeKind === "MAJOR" || value.due.mode === "KEEP");

export const assignmentDueSchema = z.object({
  expectedVersion: version,
  dueAt: nullableWhen,
  allowLate: z.boolean().optional(),
  reason: z.string().trim().max(M05_LIMITS.reasonMax).default(""),
});

export const assignmentSettingsSchema = z
  .object({
    expectedVersion: version,
    kind: z.enum(assignmentKinds).optional(),
    lessonId: m05IdSchema.nullable().optional(),
    allowedForms: allowedForms.min(1).optional(),
  })
  .refine(
    (value) =>
      value.kind !== undefined ||
      value.lessonId !== undefined ||
      value.allowedForms !== undefined,
  );

/** Mở lại nhận bài: phải nói rõ hạn mới hoặc không hạn (thiết kế 8.8). */
export const assignmentReopenSchema = z.object({
  expectedVersion: version,
  dueAt: nullableWhen,
});

export const assignmentWithdrawSchema = z.object({
  expectedVersion: version,
  reason: m05ReasonSchema,
});

const assignmentSettingsKeys = [
  "kind",
  "scope",
  "membershipIds",
  "lessonId",
  "dueAt",
  "allowLate",
  "allowedForms",
  "notifyOnPublish",
] as const;
export const assignmentRecoverySchema = z.object({
  fields: z.array(z.enum(assignmentSettingsKeys)),
  settings: z.object(settingFields),
});

export const assignmentCopySchema = z.object({
  classId: m05IdSchema.optional(),
  recoveryReleaseId: m05IdSchema.optional(),
});

export const assignmentAddTargetsSchema = z.object({
  membershipIds: z
    .array(m05IdSchema)
    .min(1)
    .max(M05_LIMITS.bulkMax)
    .refine(unique),
  /** Hạn riêng; bắt buộc khi hạn chung đã qua. null = theo hạn chung. */
  dueAt: nullableWhen.default(null),
});

export const assignmentRevokeTargetSchema = z.object({
  reason: z.string().trim().max(M05_LIMITS.reasonMax).default(""),
});

export const assignmentListSchema = z.object({
  classId: m05IdSchema.optional(),
  lessonId: m05IdSchema.optional(),
  /** Bài của lớp chưa gắn buổi (hộp "Gắn bài có sẵn"). */
  withoutLesson: z.coerce.boolean().optional(),
  stage: z.enum(assignmentStages).optional(),
  kind: z.enum(assignmentKinds).optional(),
  due: z.enum(["SOON", "PAST", "NONE"]).optional(),
  q: z.string().trim().max(100).optional(),
  cursor: z.string().max(20).optional(),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(M05_LIMITS.pageSizeMax)
    .default(M05_LIMITS.pageSizeDefault),
});
export type AssignmentListInput = z.input<typeof assignmentListSchema>;
