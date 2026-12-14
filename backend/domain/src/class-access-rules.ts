/**
 * Quyền ghi theo trạng thái LỚP và BUỔI — một nguồn duy nhất cho service và
 * giao diện (`@qllh/domain/client`), để tab này không mở khi tab kia khóa.
 *
 * | Việc                       | Lớp                 | Buổi                                   |
 * |----------------------------|---------------------|----------------------------------------|
 * | Giáo án, tổng quan lớp     | DRAFT, ACTIVE       | khác CANCELLED (soạn trước được)       |
 * | Công bố cho học viên       | ACTIVE              | SCHEDULED/COMPLETED đã công bố lịch    |
 * | Điểm danh, nhận xét        | ACTIVE, COMPLETED   | COMPLETED, hoặc SCHEDULED đã bắt đầu   |
 * | Ẩn/hiện trên lịch          | ACTIVE, COMPLETED   | CANCELLED                              |
 * | Soạn/giao/nhận bài tập     | ACTIVE              | (không phụ thuộc buổi)                 |
 * | Chuyển bài vào Thùng rác   | ACTIVE, ARCHIVED    | (không phụ thuộc buổi)                 |
 * | Chấm, trả, sửa kết quả     | ACTIVE, COMPLETED   | (không phụ thuộc buổi)                 |
 *
 * Lớp COMPLETED: mọi lần ghi điểm danh phải kèm lý do (M03 mục 8.7,
 * ATTENDANCE-024) — kể cả lần lưu đầu của buổi chưa điểm danh.
 * Lớp ARCHIVED: chỉ đọc, ngoại trừ chuyển bài tập vào Thùng rác.
 */
export type ClassStatusValue = "DRAFT" | "ACTIVE" | "COMPLETED" | "ARCHIVED";
export type LessonStatusValue =
  "DRAFT" | "SCHEDULED" | "COMPLETED" | "CANCELLED";
export type ClassFeature =
  | "program"
  | "attendance"
  | "feedback"
  | "assignments"
  | "assignmentTrash"
  | "grading"
  | "scheduleVisibility";

export const CLASS_WRITE_STATUSES: Readonly<
  Record<ClassFeature, readonly ClassStatusValue[]>
> = {
  program: ["DRAFT", "ACTIVE"],
  attendance: ["ACTIVE", "COMPLETED"],
  feedback: ["ACTIVE", "COMPLETED"],
  assignments: ["ACTIVE"],
  assignmentTrash: ["ACTIVE", "ARCHIVED"],
  grading: ["ACTIVE", "COMPLETED"],
  scheduleVisibility: ["ACTIVE", "COMPLETED"],
};

/** Lớp ở trạng thái này có cho ghi `feature` không. */
export function classAllows(feature: ClassFeature, classStatus: string) {
  return (CLASS_WRITE_STATUSES[feature] as readonly string[]).includes(
    classStatus,
  );
}

/** Lớp đã kết thúc: ghi điểm danh (lưu buổi, sửa ô) bắt buộc lý do. */
export function attendanceNeedsReason(classStatus: string) {
  return classStatus === "COMPLETED";
}

/**
 * Buổi đã "mở" cho điểm danh và nhận xét: đã diễn ra (COMPLETED) hoặc đã tới
 * giờ bắt đầu (SCHEDULED). Buổi nháp/hủy/chưa tới giờ thì chưa.
 */
export function lessonOpenForRecords(
  lesson: { status: string; startsAt: Date | string },
  now: Date,
) {
  return (
    lesson.status === "COMPLETED" ||
    (lesson.status === "SCHEDULED" &&
      now.getTime() >= new Date(lesson.startsAt).getTime())
  );
}

/** Giáo án của buổi còn sửa được (lớp cho soạn chương trình, buổi chưa hủy). */
export function lessonPlanWritable(classStatus: string, lessonStatus: string) {
  return classAllows("program", classStatus) && lessonStatus !== "CANCELLED";
}

/**
 * Công bố nội dung cho học viên chặt hơn quyền soạn (ADR 0015, D10/D11): lớp
 * đang mở, lịch của buổi đã công bố và buổi chưa hủy. Trả lý do chặn hoặc null.
 */
export function lessonPublishBlock(
  classStatus: string,
  lesson: { status: string; publishedAt: Date | string | null },
): "CLASS_NOT_ACTIVE" | "LESSON_CANCELLED" | "LESSON_NOT_PUBLISHED" | null {
  if (!classPublishes(classStatus)) return "CLASS_NOT_ACTIVE";
  if (lesson.status === "CANCELLED") return "LESSON_CANCELLED";
  if (lesson.status === "DRAFT" || lesson.publishedAt === null)
    return "LESSON_NOT_PUBLISHED";
  return null;
}

/** Lớp cho công bố/ẩn/hiện chương trình và tổng quan. */
export function classPublishes(classStatus: string) {
  return classStatus === "ACTIVE";
}
