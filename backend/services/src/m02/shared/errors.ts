import { DomainError, type M02ErrorCode } from "@qllh/domain";
import { uniqueViolation } from "../../m01/shared";

const statusByCode: Partial<Record<M02ErrorCode, number>> = {
  COURSE_NAME_TAKEN: 409,
  CLASS_NAME_TAKEN: 409,
  CLASS_FULL: 409,
  WORKSPACE_STUDENT_LIMIT: 409,
  WAITLIST_FULL: 409,
  ALREADY_MEMBER: 409,
  INVITATION_PENDING_EXISTS: 409,
  INVITATION_EXPIRED: 410,
  ADMISSION_CLOSED: 409,
  APPLICATION_COOLDOWN: 429,
  RESEND_TOO_SOON: 429,
  INVITATION_RESEND_LIMIT: 429,
  WORKSPACE_LOCKED: 423,
  INVITATION_NOT_FOR_ACCOUNT: 403,
  ROLE_NOT_ELIGIBLE: 403,
};

export function m02Error(
  code: M02ErrorCode,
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

/** Tên partial unique index (migration M02) → mã lỗi nghiệp vụ. */
const uniqueIndexCodes: Array<[string, M02ErrorCode]> = [
  ["course_name_live", "COURSE_NAME_TAKEN"],
  ["class_name_live", "CLASS_NAME_TAKEN"],
  ["application_email_open", "APPLICATION_STATE_INVALID"],
  ["application_user_open", "APPLICATION_STATE_INVALID"],
  ["invitation_email_pending", "INVITATION_PENDING_EXISTS"],
  ["invitation_user_pending", "INVITATION_PENDING_EXISTS"],
  ["seat_hold_person_live", "INVITATION_PENDING_EXISTS"],
  ["membership_live", "ALREADY_MEMBER"],
];

/** Đổi lỗi P2002 của ràng buộc M02 thành DomainError; trả null nếu không khớp. */
export function mapM02UniqueViolation(error: unknown) {
  const meta = uniqueViolation(error);
  if (!meta) return null;
  const match = uniqueIndexCodes.find(([index]) => meta.includes(index));
  return match ? m02Error(match[1]) : null;
}
