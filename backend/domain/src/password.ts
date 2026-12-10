/**
 * Chính sách mật khẩu (12–24 ký tự, chặn mật khẩu yếu bằng zxcvbn). Chỉ dùng
 * ở máy chủ: từ điển zxcvbn nặng vài trăm KB nên không nằm trong barrel
 * `@qllh/domain` (barrel được import vào trình duyệt). Import qua
 * `@qllh/domain/server`.
 */
import { z } from "zod";
import { zxcvbn, zxcvbnOptions } from "@zxcvbn-ts/core";
import * as common from "@zxcvbn-ts/language-common";
import { M01_LIMITS } from "./constants";
import { normalizeEmail, passwordLength } from "./m01";

zxcvbnOptions.setOptions({
  dictionary: common.dictionary,
  graphs: common.adjacencyGraphs,
});

const commonPasswords = new Set([
  "123456789012",
  "password1234",
  "qwertyuiop12",
  "admin123456",
  "letmein12345",
  "iloveyou1234",
]);

export function passwordWeakReason(
  password: string,
  identity?: { email?: string; name?: string },
) {
  const length = passwordLength(password);
  if (length < M01_LIMITS.passwordMin) return "PASSWORD_TOO_SHORT";
  if (length > M01_LIMITS.passwordMax) return "PASSWORD_TOO_LONG";
  const folded = password.toLocaleLowerCase("en-US");
  if (commonPasswords.has(folded)) return "PASSWORD_TOO_COMMON";
  const emailLocal = identity?.email
    ? normalizeEmail(identity.email).split("@")[0]
    : undefined;
  if (emailLocal && emailLocal.length >= 4 && folded.includes(emailLocal))
    return "PASSWORD_CONTAINS_EMAIL";
  const name = identity?.name
    ?.normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/\s+/g, "")
    .toLocaleLowerCase("en-US");
  if (name && name.length >= 4 && folded.includes(name))
    return "PASSWORD_CONTAINS_NAME";
  if (zxcvbn(password, [identity?.email ?? "", identity?.name ?? ""]).score < 2)
    return "PASSWORD_TOO_WEAK";
  return null;
}

export const passwordSchema = z.string().superRefine((value, context) => {
  const reason = passwordWeakReason(value);
  if (reason) context.addIssue({ code: "custom", message: reason, path: [] });
});
