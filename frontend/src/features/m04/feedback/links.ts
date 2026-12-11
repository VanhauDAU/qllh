/**
 * Một nơi duy nhất để nhận xét (ADR 0013, luồng chuẩn): tab Nhận xét của lớp.
 * `lessonId` mở đúng buổi, `membershipId` mở đúng học viên. Mọi lối vào (popup
 * buổi, trang chủ, trang Cần nhận xét) phải dùng hàm này, không tự ghép URL.
 */
export function feedbackHref(
  classId: string,
  lessonId?: string,
  membershipId?: string,
) {
  const params = new URLSearchParams({ tab: "nhan-xet" });
  if (lessonId) params.set("buoi", lessonId);
  if (lessonId && membershipId) params.set("hv", membershipId);
  return `/giaovien/lop-hoc/${encodeURIComponent(classId)}?${params}`;
}

/** Trang "Cần nhận xét" (buổi chờ nhận xét qua mọi lớp). */
export const FEEDBACK_INBOX_HREF = "/giaovien/nhan-xet";
