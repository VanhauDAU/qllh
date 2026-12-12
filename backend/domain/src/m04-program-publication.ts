/**
 * Schema công bố chương trình (ADR 0015, D01–D24). Hằng số và hàm thuần ở
 * `m04-program-publication-rules.ts`.
 */
import { z } from "zod";
import {
  PROGRAM_PUBLICATION_LIMITS as L,
  programActions,
  programActionUsesDraft,
  programActionUsesRelease,
  programPolicyModes,
  syllabusActions,
} from "./m04-program-publication-rules";

export * from "./m04-program-publication-rules";

const id = z.string().min(1).max(40);
const version = z.number().int().min(0);
const offset = z.number().int().min(L.offsetMinutesMin).max(L.offsetMinutesMax);

/**
 * Mốc mở nội dung. FIXED_TIME gửi giờ địa phương của LỚP, máy chủ đổi sang
 * instant; giờ rơi vào lúc đổi giờ mùa hè phải kèm `dstChoice` (EX22).
 */
export const programReleaseSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("BEFORE_START"), offsetMinutes: offset }).strict(),
  z.object({ mode: z.literal("AT_START") }).strict(),
  z.object({ mode: z.literal("ON_COMPLETION") }).strict(),
  z
    .object({
      mode: z.literal("FIXED_TIME"),
      localDate: z.iso.date(),
      localTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
      dstChoice: z.enum(["SHIFT_FORWARD", "EARLIER", "LATER"]).optional(),
    })
    .strict(),
]);
export type ProgramReleaseInput = z.infer<typeof programReleaseSchema>;

export const programActionItemSchema = z
  .object({
    lessonId: id,
    expectedDraftVersion: version.optional(),
    expectedPublicationVersion: version,
    expectedLessonVersion: version,
  })
  .strict();
export type ProgramActionItem = z.infer<typeof programActionItemSchema>;

const actionShape = {
  action: z.enum(programActions),
  items: z.array(programActionItemSchema).min(1).max(L.batchMax),
  release: programReleaseSchema.optional(),
  replacePending: z.boolean().default(false),
};

function checkAction(
  value: {
    action: (typeof programActions)[number];
    items: ProgramActionItem[];
    release?: ProgramReleaseInput;
  },
  ctx: z.RefinementCtx,
) {
  const issue = (path: (string | number)[], message: string) =>
    ctx.addIssue({ code: "custom", path, message });
  if (programActionUsesRelease(value.action) !== (value.release !== undefined))
    issue(["release"], "RELEASE_MISMATCH");
  const seen = new Set<string>();
  value.items.forEach((item, index) => {
    if (seen.has(item.lessonId))
      issue(["items", index, "lessonId"], "DUPLICATE_LESSON");
    seen.add(item.lessonId);
    if (
      programActionUsesDraft(value.action) &&
      item.expectedDraftVersion === undefined
    )
      issue(["items", index, "expectedDraftVersion"], "DRAFT_VERSION_REQUIRED");
  });
}

export const programPreviewSchema = z
  .object(actionShape)
  .strict()
  .superRefine(checkAction);
export type ProgramPreviewInput = z.infer<typeof programPreviewSchema>;

export const programExecuteSchema = z
  .object({ ...actionShape, previewToken: z.string().min(1).max(4000) })
  .strict()
  .superRefine(checkAction);

const syllabusShape = {
  action: z.enum(syllabusActions),
  expectedSyllabusVersion: version.optional(),
  expectedPublicationVersion: version,
  expectedClassVersion: version,
};
const syllabusCheck = (value: {
  action: (typeof syllabusActions)[number];
  expectedSyllabusVersion?: number;
}) =>
  value.action !== "PUBLISH_NOW" || value.expectedSyllabusVersion !== undefined;
const syllabusIssue = {
  path: ["expectedSyllabusVersion"],
  message: "DRAFT_VERSION_REQUIRED",
};

export const syllabusPreviewSchema = z
  .object(syllabusShape)
  .strict()
  .refine(syllabusCheck, syllabusIssue);
export type SyllabusPreviewInput = z.infer<typeof syllabusPreviewSchema>;
export const syllabusExecuteSchema = z
  .object({ ...syllabusShape, previewToken: z.string().min(1).max(4000) })
  .strict()
  .refine(syllabusCheck, syllabusIssue);

/** Mặc định công bố của lớp: số phút chỉ đi với BEFORE_START. */
export const programPolicySchema = z
  .object({
    defaultMode: z.enum(programPolicyModes),
    defaultOffsetMinutes: offset.nullable().default(null),
    expectedVersion: version,
  })
  .strict()
  .refine(
    (value) =>
      (value.defaultMode === "BEFORE_START") ===
      (value.defaultOffsetMinutes !== null),
    { path: ["defaultOffsetMinutes"], message: "OFFSET_MISMATCH" },
  );

export const programHistoryQuerySchema = z.object({
  cursor: z.string().min(1).max(40).optional(),
  revisionId: id.optional(),
});
