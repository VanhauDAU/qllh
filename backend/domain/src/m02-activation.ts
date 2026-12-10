/**
 * Kích hoạt tài khoản học viên từ lời mời: chứa `passwordSchema` (zxcvbn) nên
 * chỉ dùng ở máy chủ, import qua `@qllh/domain/server`.
 */
import { z } from "zod";
import { personNameSchema, phoneSchema, timezoneSchema } from "./m01";
import { tokenSchema } from "./m02-admissions";
import { passwordSchema } from "./password";

export const studentActivationSchema = z.object({
  token: tokenSchema.shape.token,
  name: personNameSchema,
  phoneE164: phoneSchema,
  password: passwordSchema,
  locale: z.enum(["vi", "en", "zh-CN"]),
  timezone: timezoneSchema,
});

/**
 * Đăng nhập lần đầu của tài khoản Student do giáo viên cấp (ADR 0009): đổi
 * mật khẩu tạm và nhập số điện thoại (tài khoản ACTIVE bắt buộc có số, ràng
 * buộc `User_active_identity_check`). Hồ sơ khác học viên tự bổ sung sau.
 * Chính sách mật khẩu kiểm ở adapter (kèm email/tên) để trả đúng mã `PASSWORD_*`.
 */
export const firstLoginSchema = z.object({
  newPassword: z.string().min(1).max(200),
  phoneE164: phoneSchema,
});
