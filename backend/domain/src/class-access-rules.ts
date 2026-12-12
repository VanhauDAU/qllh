/**
 * Quyền ghi theo trạng thái LỚP và BUỔI — một nguồn duy nhất cho service và
 * giao diện (`@qllh/domain/client`), để tab này không mở khi tab kia khóa.
 *
 * | Việc                       | Lớp                 | Buổi                                   |
 * |----------------------------|---------------------|----------------------------------------|
 * | Giáo án, tổng quan lớp     | DRAFT, ACTIVE       | khác CANCELLED (soạn trước được)       |
 * | Điểm danh, nhận xét        | ACTIVE, COMPLETED   | COMPLETED, hoặc SCHEDULED đã bắt đầu   |
 * | Soạn/giao/nhận bài tập     | ACTIVE              | (không phụ thuộc buổi)                 |
 * | Chấm, trả, sửa kết quả     | ACTIVE, COMPLETED   | (không phụ thuộc buổi)                 |
 *
 * Lớp COMPLETED: mọi lần ghi điểm danh phải kèm lý do (M03 mục 8.7,
 * ATTENDANCE-024) — kể cả lần lưu đầu của buổi chưa điểm danh.
 * Lớp ARCHIVED: chỉ đọc mọi thứ.
 */
export type ClassStatusValue = "DRAFT" | "ACTIVE" | "COMPLETED" | "ARCHIVED";
export type LessonStatusValue =
  "DRAFT" | "SCHEDULED" | "COMPLETED" | "CANCELLED";
export type ClassFeature =
  "program" | "attendance" | "feedback" | "assignments" | "grading";

export const CLASS_WRITE_STATUSES: Readonly<
  Record<ClassFeature, readonly ClassStatusValue[]>
> = {
  program: ["DRAFT", "ACTIVE"],
  attendance: ["ACTIVE", "COMPLETED"],
  feedback: ["ACTIVE", "COMPLETED"],
  assignments: ["ACTIVE"],
  grading: ["ACTIVE", "COMPLETED"],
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
