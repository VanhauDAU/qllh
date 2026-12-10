import { DomainError, type M04ErrorCode } from "@qllh/domain";
import { uniqueViolation } from "../../m01/shared";

const statusByCode: Partial<Record<M04ErrorCode, number>> = {
  UPLOAD_NOT_FOUND: 404,
  FILE_NOT_FOUND: 404,
  FOLDER_NOT_FOUND: 404,
  DOCUMENT_NOT_FOUND: 404,
  VERSION_NOT_FOUND: 404,
  SHARE_NOT_FOUND: 404,
  JOURNAL_NOT_FOUND: 404,
  TEMPLATE_NOT_FOUND: 404,
  FILE_TYPE_BLOCKED: 422,
  FILE_TYPE_NOT_ALLOWED: 422,
  FILE_TOO_LARGE: 413,
  QUOTA_EXCEEDED: 409,
  UPLOAD_EXPIRED: 410,
  EXTERNAL_URL_INVALID: 422,
  JOURNAL_CONTENT_INVALID: 422,
  JOURNAL_LIMIT: 422,
};

export function m04Error(
  code: M04ErrorCode,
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

/** Tên unique index (migration M04) → mã lỗi nghiệp vụ. */
const uniqueIndexCodes: Array<[string, M04ErrorCode]> = [
  ["folder_sibling_name", "NAME_CONFLICT"],
  ["document_share_live", "SHARE_EXISTS"],
  ["journal_lessonid", "JOURNAL_EXISTS"],
];

/** Đổi P2002 của ràng buộc M04 thành DomainError; trả null nếu không khớp. */
export function mapM04UniqueViolation(error: unknown) {
  const meta = uniqueViolation(error);
  if (!meta) return null;
  const match = uniqueIndexCodes.find(([index]) => meta.includes(index));
  return match ? m04Error(match[1]) : null;
}

function errorText(error: unknown) {
  if (typeof error !== "object" || error === null) return "";
  const seen = new Set<unknown>();
  const parts: string[] = [];
  const visit = (value: unknown) => {
    if (typeof value === "string") parts.push(value);
    else if (typeof value === "object" && value !== null && !seen.has(value)) {
      seen.add(value);
      for (const key of Object.getOwnPropertyNames(value))
        visit((value as Record<string, unknown>)[key]);
    }
  };
  visit(error);
  return parts.join(" ");
}

/**
 * Lỗi trigger M04 (SQLSTATE 23514) → mã nghiệp vụ: lớp chặn cuối cùng khi
 * service bỏ sót kiểm tra hoặc hai lệnh chạy đua.
 */
export function mapM04TriggerViolation(error: unknown) {
  const text = errorText(error);
  if (text.includes("M04_ROOT_IMMUTABLE")) return m04Error("ROOT_IMMUTABLE");
  if (text.includes("M04_REVISION_PUBLISHED"))
    return m04Error("JOURNAL_ALREADY_PUBLISHED");
  return null;
}
