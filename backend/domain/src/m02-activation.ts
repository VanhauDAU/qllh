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
 * mật khẩu tạm và bổ sung hồ sơ trong một bước. Chính sách mật khẩu kiểm ở
 * adapter (kèm email/tên) để trả đúng mã lỗi `PASSWORD_*` cho giao diện.
 */
export const firstLoginSchema = z.object({
  newPassword: z.string().min(1).max(200),
  name: personNameSchema,
  chineseName: z.string().trim().max(50).optional().nullable(),
  phoneE164: phoneSchema,
  locale: z.enum(["vi", "en", "zh-CN"]),
  timezone: timezoneSchema,
});
