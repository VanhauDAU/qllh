/**
 * Chính sách mật khẩu: 8–24 ký tự và không nằm trong danh sách mật khẩu phổ
 * biến. Chủ dự án nới ngày 10/12/2026: bỏ chặn email/tên và chấm điểm zxcvbn.
 * Chỉ dùng ở máy chủ; import qua `@qllh/domain/server`.
 */
import { z } from "zod";
import { M01_LIMITS } from "./constants";
import { passwordLength } from "./m01";

const commonPasswords = new Set([
  "12345678",
  "123456789",
  "1234567890",
  "123456789012",
  "87654321",
  "11111111",
  "00000000",
  "12341234",
  "password",
  "password1",
  "password123",
  "password1234",
  "qwertyui",
  "qwerty123",
  "qwertyuiop",
  "qwertyuiop12",
  "abcd1234",
  "abc12345",
  "admin123",
  "admin123456",
  "iloveyou",
  "iloveyou1234",
  "letmein1",
  "letmein12345",
  "matkhau123",
]);

export function passwordWeakReason(password: string) {
  const length = passwordLength(password);
  if (length < M01_LIMITS.passwordMin) return "PASSWORD_TOO_SHORT";
  if (length > M01_LIMITS.passwordMax) return "PASSWORD_TOO_LONG";
  if (commonPasswords.has(password.toLocaleLowerCase("en-US")))
    return "PASSWORD_TOO_COMMON";
  return null;
}

export const passwordSchema = z.string().superRefine((value, context) => {
  const reason = passwordWeakReason(value);
  if (reason) context.addIssue({ code: "custom", message: reason, path: [] });
});
