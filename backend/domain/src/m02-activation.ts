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
