import { DomainError, type M03ErrorCode } from "@qllh/domain";
import { uniqueViolation } from "../../m01/shared";

const statusByCode: Partial<Record<M03ErrorCode, number>> = {
  LESSON_NOT_FOUND: 404,
  MEMBERSHIP_NOT_FOUND: 404,
  STUDENT_NOT_FOUND: 404,
  HOLIDAY_NOT_FOUND: 404,
  LESSON_DURATION_INVALID: 422,
  DST_CHOICE_REQUIRED: 422,
  INVALID_TIMEZONE: 422,
  PAST_REASON_REQUIRED: 422,
  SHORT_NOTICE_REASON_REQUIRED: 422,
  CORRECTION_REASON_REQUIRED: 422,
  ATTENDANCE_UNCHANGED: 422,
  JOIN_NOT_ALLOWED: 403,
};

export function m03Error(
  code: M03ErrorCode,
  details?: Record<string, unknown>,
  status?: number,
) {
  return new DomainError(
    code,
    undefined,
    status ?? statusByCode[code] ?? 409,
    details,
  );
}

/** Tên partial unique index (migration M03) → mã lỗi nghiệp vụ. */
const uniqueIndexCodes: Array<[string, M03ErrorCode]> = [
  ["membership_request_pending", "MEMBERSHIP_REQUEST_PENDING"],
  ["lesson_makeup_live", "MAKEUP_EXISTS"],
  ["absence_current", "ABSENCE_EXISTS"],
  ["dispute_open", "DISPUTE_OPEN_EXISTS"],
];

/** Đổi lỗi P2002 của ràng buộc M03 thành DomainError; trả null nếu không khớp. */
export function mapM03UniqueViolation(error: unknown) {
  const meta = uniqueViolation(error);
  if (!meta) return null;
  const match = uniqueIndexCodes.find(([index]) => meta.includes(index));
  return match ? m03Error(match[1]) : null;
}

/**
 * Exclusion `lesson_no_overlap` (SQLSTATE 23P01) — lớp chặn cuối cùng khi hai
 * lệnh công bố chạy đua (SQ-M03-01). Service vẫn kiểm tra trước dưới khóa
 * Workspace để trả chi tiết buổi trùng.
 */
export function isLessonOverlapViolation(error: unknown) {
  if (typeof error !== "object" || error === null) return false;
  const seen = new Set<unknown>();
  const visit = (value: unknown): boolean => {
    if (typeof value === "string")
      return value.includes("lesson_no_overlap") || value === "23P01";
    if (typeof value !== "object" || value === null || seen.has(value))
      return false;
    seen.add(value);
    for (const key of Object.getOwnPropertyNames(value))
      if (visit((value as Record<string, unknown>)[key])) return true;
    return false;
  };
  return visit(error);
}
