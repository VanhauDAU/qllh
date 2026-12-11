/**
 * Schema giáo án, mẫu giáo án và tổng quan lớp (ADR 0013, Q06–Q08). Hằng số
 * và hàm thuần ở `m04-lesson-plan-rules.ts`.
 */
import { z } from "zod";
import { LESSON_PLAN_LIMITS as L } from "./m04-lesson-plan-rules";

export * from "./m04-lesson-plan-rules";

const text = (max: number) => z.string().max(max).default("");
const id = z.string().min(1).max(40);
const version = z.number().int().min(0);

/**
 * Một bước của tiến trình buổi. Tên được để trống khi giáo viên vừa thêm dòng
 * (tự lưu chạy trước khi gõ xong); bước trống hoàn toàn bị bỏ khi đọc.
 */
export const lessonPlanStepSchema = z
  .object({
    title: z.string().max(L.stepTitleMax).default(""),
    minutes: z.number().int().min(0).max(L.stepMinutesMax).default(0),
    note: z.string().max(L.stepNoteMax).default(""),
  })
  .strip();

export const lessonPlanStepsSchema = z
  .array(lessonPlanStepSchema)
  .max(L.stepsMax);

/** Nội dung giáo án (dùng cho lưu giáo án và mẫu). */
export const lessonPlanContentSchema = z.object({
  title: text(L.titleMax),
  objectives: text(L.objectivesMax),
  steps: lessonPlanStepsSchema.default([]),
  content: text(L.contentMax),
  preparation: text(L.preparationMax),
  studentNotes: text(L.studentNotesMax),
  teacherNote: text(L.teacherNoteMax),
});

/** Tự lưu giáo án: cả nội dung + `expectedVersion` (0 khi chưa có). */
export const lessonPlanSaveSchema = lessonPlanContentSchema.extend({
  expectedVersion: version,
});
export type LessonPlanSaveInput = z.input<typeof lessonPlanSaveSchema>;

/** Sao chép giáo án của buổi khác (ghi đè giáo án hiện tại). */
export const lessonPlanCopySchema = z.object({
  fromLessonId: id,
  expectedVersion: version,
});

/** Dùng mẫu cho một buổi (ghi đè giáo án hiện tại). */
export const lessonPlanApplyTemplateSchema = z.object({
  templateId: id,
  expectedVersion: version,
});

const templateName = z.string().trim().min(1).max(L.templateNameMax);

/** Tạo mẫu: từ giáo án của một buổi, hoặc từ nội dung gửi kèm. */
export const lessonPlanTemplateCreateSchema = z.union([
  z.object({ name: templateName, fromLessonId: id }).strict(),
  lessonPlanContentSchema.extend({ name: templateName }).strict(),
]);

/**
 * Sửa mẫu: đổi tên và/hoặc nội dung. Trường không gửi giữ nguyên — không dùng
 * `.partial()` của schema có `.default()` vì zod v4 vẫn điền mặc định (đổi tên
 * sẽ xóa sạch nội dung).
 */
export const lessonPlanTemplateUpdateSchema = z.object({
  name: templateName.optional(),
  title: z.string().max(L.titleMax).optional(),
  objectives: z.string().max(L.objectivesMax).optional(),
  steps: lessonPlanStepsSchema.optional(),
  content: z.string().max(L.contentMax).optional(),
  preparation: z.string().max(L.preparationMax).optional(),
  studentNotes: z.string().max(L.studentNotesMax).optional(),
  teacherNote: z.string().max(L.teacherNoteMax).optional(),
  expectedVersion: version,
});

/** Tổng quan lớp (mục "Tổng quát" của tab Chương trình). */
export const classSyllabusSaveSchema = z.object({
  overview: z.string().max(L.syllabusMax),
  expectedVersion: version,
});
