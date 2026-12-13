import { z } from "zod";
import { quizAnswersSchema } from "./m05-quiz";
import {
  M05_LIMITS,
  M05_SETTING_BOUNDS,
  m05IdSchema,
  m05LinkSchema,
  m05ReasonSchema,
  plainText,
} from "./m05";

const expectedVersion = z.number().int().nonnegative();
const membership = z.object({ membershipId: m05IdSchema });
const draftIdentity = membership.extend({
  revisionId: m05IdSchema.optional(),
  attemptId: m05IdSchema,
  expectedVersion,
});

export const draftCommand = z.discriminatedUnion("action", [
  membership.extend({ action: z.literal("open") }),
  membership.extend({ action: z.literal("tabHidden"), attemptId: m05IdSchema }),
  draftIdentity.extend({
    action: z.literal("save"),
    quizAnswers: quizAnswersSchema.optional(),
    text: plainText(M05_SETTING_BOUNDS["submission.max_text_chars"][1]),
    links: z
      .array(m05LinkSchema)
      .max(M05_SETTING_BOUNDS["submission.max_links"][1]),
  }),
  membership.extend({
    action: z.literal("detach"),
    attemptId: m05IdSchema,
    assetId: m05IdSchema,
  }),
]);

export const submitCommand = draftIdentity;

const dueAt = z.iso
  .datetime({ offset: true })
  .transform((iso) => new Date(iso));
export const extendDueCommand = z.object({
  assignmentId: m05IdSchema.optional(),
  targetIds: z.array(m05IdSchema).min(1).max(M05_LIMITS.bulkMax).optional(),
  dueAt,
  reason: z.string().trim().max(M05_LIMITS.reasonMax).optional(),
});

export const resubmitCommand = z.object({
  dueAt: dueAt.nullable().default(null),
  reason: m05ReasonSchema,
});

export const cancelResubmitCommand = z.object({
  resubmitRequestId: m05IdSchema,
});

export const memberAssignmentQuery = z.object({
  membershipId: m05IdSchema.optional(),
  state: z.enum(["todo", "submitted", "returned"]).optional(),
  cursor: m05IdSchema.optional(),
});

export function assignmentGroup(label: string) {
  if (label === "RETURNED") return "returned";
  if (label === "SUBMITTED" || label === "SUBMITTED_LATE") return "submitted";
  return "todo";
}
