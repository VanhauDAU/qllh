/**
 * Một nơi duy nhất để soạn giáo án (ADR 0013, luồng chuẩn): tab Chương trình
 * của lớp. `lessonId` mở đúng buổi; không có thì mở mục "Tổng quát". Mọi lối
 * vào (popup buổi, thẻ Giáo án ở tab Nhận xét) dùng hàm này, không tự ghép URL.
 */
export function programHref(classId: string, lessonId?: string) {
  const params = new URLSearchParams({ tab: "chuong-trinh" });
  if (lessonId) params.set("buoi", lessonId);
  return `/giaovien/lop-hoc/${encodeURIComponent(classId)}?${params}`;
}

/** Cổng học viên: tab Chương trình của lớp mình học (đường dẫn tương đối). */
export function memberProgramHref(lessonId?: string) {
  const params = new URLSearchParams({ tab: "chuong-trinh" });
  if (lessonId) params.set("buoi", lessonId);
  return `?${params}`;
}
