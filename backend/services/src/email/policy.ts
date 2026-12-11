import { M02_EVENTS } from "../m02/shared/events";
import { M03_EVENTS } from "../m03/shared/events";
import { M04_EVENTS } from "@qllh/domain";

/**
 * Chính sách gửi email (ADR 0010). Giai đoạn đầu gửi qua Resend gói miễn phí
 * (100 thư/ngày) nên mặc định chỉ gửi email thiết yếu: link một lần, mật khẩu
 * tạm, kết quả với người chưa có tài khoản, khóa tài khoản, cảnh báo bảo mật
 * quan trọng, hủy/đổi giờ buổi học, quota kho. Email còn lại đã có thông báo
 * trong ứng dụng nên tạm không gửi. `EMAIL_POLICY=all` bật lại toàn bộ.
 */
export type EmailPolicy = "essential" | "all";

export function emailPolicy(
  value: string | undefined = process.env.EMAIL_POLICY,
): EmailPolicy {
  return value?.trim().toLowerCase() === "all" ? "all" : "essential";
}

/** Sự kiện M01/M02 chỉ gửi email khi `EMAIL_POLICY=all`. */
const OPTIONAL_EVENTS = new Set<string>([
  // Người dùng vừa tự kích hoạt, màn hình đã báo thành công.
  "identity.teacher.activated",
  // Lời mời hết hạn/thu hồi: mở link cũ sẽ thấy trạng thái.
  M02_EVENTS.invitationRevoked,
  M02_EVENTS.invitationExpired,
  // Giáo viên đã có thông báo trong ứng dụng.
  M02_EVENTS.waitlistSeatAvailable,
  // Thư báo hủy đơn/lời mời còn treo khi lớp kết thúc.
  M02_EVENTS.classCompleted,
  // Nhận xét buổi học (ADR 0013, Q05): học viên đã có thông báo trong ứng dụng.
  M04_EVENTS.feedbackSent,
  M04_EVENTS.feedbackUpdated,
]);

/**
 * M03 chỉ giữ hai email làm học viên đến lớp nhầm nếu không biết; nhắc lịch,
 * công bố lịch, điểm danh, báo vắng, đối soát, trạng thái lớp đều đã có
 * thông báo trong ứng dụng.
 */
const M03_ESSENTIAL = new Set<string>([
  M03_EVENTS.lessonCancelled,
  M03_EVENTS.lessonRescheduled,
]);

/** Email của sự kiện outbox này có thuộc nhóm thiết yếu không. */
export function isEssentialEventEmail(type: string, payload?: unknown) {
  if (type.startsWith("m03.")) return M03_ESSENTIAL.has(type);
  if (type === M02_EVENTS.invitationAccepted) {
    // Tự nhận lời mời thì đã thấy kết quả trên màn hình; giáo viên thêm vào
    // lớp thì email là cách duy nhất học viên biết.
    const data = (payload ?? {}) as Record<string, unknown>;
    return data.addedByTeacher === true;
  }
  return !OPTIONAL_EVENTS.has(type);
}

export function shouldEmailEvent(
  type: string,
  payload?: unknown,
  policy: EmailPolicy = emailPolicy(),
) {
  return policy === "all" || isEssentialEventEmail(type, payload);
}

/**
 * Cảnh báo bảo mật chỉ gửi khi `EMAIL_POLICY=all`: đăng nhập thiết bị mới
 * (trình duyệt cập nhật cũng bị tính là mới), liên kết/gỡ Google, bật TOTP.
 * Đổi mật khẩu và tắt TOTP luôn gửi.
 */
const OPTIONAL_SECURITY_PATHS = new Set([
  "/sign-in/email",
  "/callback/google",
  "/link-social",
  "/unlink-account",
  "/two-factor/enable",
]);

export function shouldSendSecurityAlert(
  path: string,
  policy: EmailPolicy = emailPolicy(),
) {
  return policy === "all" || !OPTIONAL_SECURITY_PATHS.has(path);
}
