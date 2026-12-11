/**
 * Chương trình lớp — giáo án theo buổi, mẫu giáo án, tổng quan lớp (ADR 0013,
 * docs/02-tong-quan/m04-nhan-xet-chuong-trinh-thiet-ke.md mục 4, Q06–Q09).
 * Phần thuần (không zod) dùng chung cho service và giao diện
 * (`@qllh/domain/client`); schema zod ở `m04-lesson-plan.ts`.
 *
 * Q06: giáo án là văn bản thường có cấu trúc, không rich text, không HTML.
 */
export const LESSON_PLAN_LIMITS = {
  titleMax: 150,
  objectivesMax: 2000,
  stepsMax: 20,
  stepTitleMax: 150,
  stepMinutesMax: 600,
  stepNoteMax: 1000,
  contentMax: 10_000,
  preparationMax: 2000,
  studentNotesMax: 5000,
  teacherNoteMax: 5000,
  /** Q08: mẫu giáo án theo workspace. */
  templatesMax: 30,
  templateNameMax: 100,
  syllabusMax: 10_000,
} as const;

export type LessonPlanStep = { title: string; minutes: number; note: string };

/** Nội dung một giáo án (cũng là nội dung một mẫu). */
export type LessonPlanContent = {
  title: string;
  objectives: string;
  steps: LessonPlanStep[];
  content: string;
  preparation: string;
  studentNotes: string;
  teacherNote: string;
};

/** Các trường văn bản (không kể `steps`) theo thứ tự hiển thị. */
export const lessonPlanTextFields = [
  "title",
  "objectives",
  "content",
  "preparation",
  "studentNotes",
  "teacherNote",
] as const;

export function emptyLessonPlan(): LessonPlanContent {
  return {
    title: "",
    objectives: "",
    steps: [],
    content: "",
    preparation: "",
    studentNotes: "",
    teacherNote: "",
  };
}

/** Giáo án không có chữ nào (kể cả bước trống) được coi là chưa soạn. */
export function lessonPlanIsEmpty(plan: LessonPlanContent) {
  return (
    lessonPlanTextFields.every((field) => !plan[field].trim()) &&
    plan.steps.every((step) => !step.title.trim() && !step.note.trim())
  );
}

/** Tổng số phút của các bước. */
export function lessonPlanMinutes(steps: readonly LessonPlanStep[]) {
  return steps.reduce((sum, step) => sum + (step.minutes || 0), 0);
}
