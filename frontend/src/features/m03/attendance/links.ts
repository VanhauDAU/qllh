/**
 * Một nơi duy nhất để điểm danh (ADR 0013, "luồng chuẩn"): tab Điểm danh của
 * lớp. `lessonId` mở chế độ "Buổi" (chi tiết một buổi); không có thì là "Bảng".
 * Mọi lối vào (popup buổi, nhắc vào học, trang chủ, trang Điểm danh tổng hợp)
 * phải dùng hàm này, không tự ghép URL.
 */
export function attendanceHref(classId: string, lessonId?: string) {
  const base = `/giaovien/lop-hoc/${encodeURIComponent(classId)}?tab=diem-danh`;
  return lessonId ? `${base}&buoi=${encodeURIComponent(lessonId)}` : base;
}

/** Đang mở đúng buổi `lessonId` ở tab Điểm danh của lớp `classId`? */
export function isAttendanceLessonPage(
  pathname: string,
  search: URLSearchParams,
  classId: string,
  lessonId: string,
) {
  return (
    pathname === `/giaovien/lop-hoc/${classId}` &&
    search.get("tab") === "diem-danh" &&
    search.get("buoi") === lessonId
  );
}
