/**
 * Mật khẩu tạm cho tài khoản Student do giáo viên cấp (ADR 0009). Chỉ dùng ở
 * máy chủ (crypto của Node + kiểm tra zxcvbn); import qua `@qllh/domain/server`.
 *
 * Dạng `Hmk-4827-tqp`: 12 ký tự (mức tối thiểu của chính sách M01), gọn để
 * đọc to hay chép tay; bỏ các ký tự dễ nhầm (0/O, 1/l/I). Luôn qua chính
 * sách mật khẩu M01.
 */
import { randomInt } from "node:crypto";
import { passwordWeakReason } from "./password";

const UPPER = "ABCDEFGHJKMNPQRSTUVWXYZ";
const LOWER = "abcdefghjkmnpqrstuvwxyz";
const DIGITS = "23456789";

const pick = (alphabet: string) => alphabet[randomInt(alphabet.length)]!;
const group = (alphabet: string, size: number) =>
  Array.from({ length: size }, () => pick(alphabet)).join("");

/** Ký tự không bao giờ xuất hiện trong mật khẩu tạm. */
export const TEMP_PASSWORD_AMBIGUOUS = "0O1lI";

export function generateTemporaryPassword() {
  for (;;) {
    const password = `${pick(UPPER)}${group(LOWER, 2)}-${group(DIGITS, 4)}-${group(LOWER, 3)}`;
    if (!passwordWeakReason(password)) return password;
  }
}
