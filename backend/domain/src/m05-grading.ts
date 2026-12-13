import { z } from "zod";
import { quizMarksSchema } from "./m05-quiz";
import { m05IdSchema } from "./m05";
export const gradeVersion = z.number().int().nonnegative();
export const gradeReturn = z.object({
  expectedVersion: gradeVersion,
  changeReason: z.string().trim().max(1000).optional(),
});
export const gradeDraft = z.object({
  gradeId: m05IdSchema.nullable(),
  expectedVersion: gradeVersion,
  score: z.number().finite().nullable(),
  passed: z.boolean().nullable(),
  feedback: z.string().max(10000),
  quizMarks: quizMarksSchema.optional(),
});
export const privateNote = z.object({
  expectedVersion: gradeVersion,
  body: z.string().max(5000),
});
export const bulkReturn = z.object({
  items: z
    .array(gradeReturn.extend({ gradeId: m05IdSchema }))
    .min(1)
    .max(500),
});
const reviewResponse = z.object({
  response: z.string().trim().min(1).max(2000),
});
/** Giữ kết quả: kèm bản đã trả mới nhất mà giáo viên đang nhìn thấy. */
export const reviewKeep = reviewResponse.extend({
  currentGradeId: m05IdSchema,
});
/** Sửa kết quả: trả đúng bản nháp này làm câu trả lời. */
export const reviewCorrect = reviewResponse
  .extend(gradeReturn.shape)
  .extend({ gradeId: m05IdSchema });
export const memberReview = z.object({
  membershipId: m05IdSchema,
  assignmentId: m05IdSchema,
  body: z.string().trim().min(1).max(2000).optional(),
});
export const finalDraft = z.object({
  id: m05IdSchema.nullable(),
  expectedVersion: gradeVersion,
  comment: z.string().max(5000),
  score: z.number().finite().nullable(),
  maxScore: z.number().finite().nullable(),
  passed: z.boolean().nullable(),
});
export function gradingCsv(rows: readonly (readonly string[])[]) {
  const cell = (value: string) =>
    '"' +
    (/^[=+@\-\t\r\n]|^\s+[=+@-]/u.test(value) ? "'" : "") +
    value.replaceAll('"', '""') +
    '"';
  return (
    "\uFEFF" + rows.map((row) => row.map(cell).join(",")).join("\r\n") + "\r\n"
  );
}
