/** Input riêng của phân hệ học viên M03. */
import { z } from "zod";
import { M03_LIMITS } from "./m03";

const id = z.string().min(1).max(100);
const reason = z.string().trim().min(1).max(M03_LIMITS.reasonMax);
const date = z.iso.date();
export const studentListQuery = z.object({
  q: z.string().trim().max(100).optional(),
  classId: id.optional(),
  status: z
    .enum(["ACTIVE", "PAUSED", "WITHDRAWN", "COMPLETED", "TRANSFERRED"])
    .optional(),
  tagId: id.optional(),
  cursor: id.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});
export const studentNoteInput = z.object({
  body: z.string().trim().min(1).max(M03_LIMITS.studentNoteMax),
  expectedVersion: z.number().int().min(0).optional(),
});
export const studentTagsInput = z.object({
  labels: z
    .array(z.string().trim().min(1).max(M03_LIMITS.tagLabelMax))
    .max(M03_LIMITS.tagsPerStudent),
});
export const studentBulkInput = z.object({
  studentIds: z.array(id).min(1).max(100),
  action: z.enum(["TAG", "EXPORT"]),
  labels: z
    .array(z.string().trim().min(1).max(M03_LIMITS.tagLabelMax))
    .max(M03_LIMITS.tagsPerStudent)
    .optional(),
});
export const membershipPauseInput = z.object({
  expectedVersion: z.number().int().min(0),
  effectiveDate: date,
  expectedReturn: date.optional(),
  keepSeat: z.boolean(),
  reason,
});
export const membershipReturnInput = z.object({
  expectedVersion: z.number().int().min(0),
  reason,
});
export const membershipWithdrawInput = z.object({
  expectedVersion: z.number().int().min(0),
  effectiveDate: date,
  reason,
  confirmed: z.literal(true),
});
export const membershipRequestInput = z.object({
  kind: z.enum(["PAUSE", "RETURN", "WITHDRAW"]),
  requestedStart: date.optional(),
  expectedReturn: date.optional(),
  reason: z.string().trim().max(M03_LIMITS.reasonMax).optional(),
});
export const membershipReviewInput = z.object({
  expectedVersion: z.number().int().min(0),
  reviewReason: reason,
  keepSeat: z.boolean().optional(),
});
export const historyPreviewInput = z.object({
  changeId: id,
  toStatus: z.enum([
    "ACTIVE",
    "PAUSED",
    "WITHDRAWN",
    "COMPLETED",
    "TRANSFERRED",
  ]),
  effectiveDate: date,
  keepSeat: z.boolean(),
});
export const historyApplyInput = historyPreviewInput.extend({
  expectedVersion: z.number().int().min(0),
  reason,
});
