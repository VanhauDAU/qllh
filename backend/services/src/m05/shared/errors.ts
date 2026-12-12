import { DomainError, type M05ErrorCode } from "@qllh/domain";
import { uniqueViolation } from "../../m01/shared";
import { m04Error } from "../../m04/shared";

const statusByCode: Partial<Record<M05ErrorCode, number>> = {
  ASSIGNMENT_NOT_FOUND: 404,
  TARGET_NOT_FOUND: 404,
  SUBMISSION_NOT_FOUND: 404,
  GRADE_NOT_FOUND: 404,
  DISPUTE_NOT_FOUND: 404,
  ASSIGNMENT_NOT_PUBLISHABLE: 422,
  DUE_IN_PAST: 422,
  TARGET_NOT_ELIGIBLE: 422,
  SUBMISSION_EMPTY: 422,
  SUBMISSION_FORM_NOT_ALLOWED: 422,
  SUBMISSION_LIMIT: 422,
  SCORE_OUT_OF_RANGE: 422,
  GRADE_INCOMPLETE: 422,
  GRADE_MODE_MISMATCH: 422,
  CHANGE_REASON_REQUIRED: 422,
};

export function m05Error(
  code: M05ErrorCode,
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

/** Tên partial unique index (migration M05) → mã lỗi nghiệp vụ. */
const uniqueIndexCodes: Array<[string, M05ErrorCode]> = [
  ["resubmit_open", "RESUBMIT_EXISTS"],
  ["grade_dispute_pending", "DISPUTE_EXISTS"],
  ["grade_one_draft", "GRADE_DRAFT_STALE"],
  ["final_evaluation_one_draft", "GRADE_DRAFT_STALE"],
];

/** Lỗi trigger/hàm SQL M05 → mã nghiệp vụ (chuỗi cụ thể đứng trước). */
const triggerCodes: Array<[string, () => DomainError]> = [
  ["M05_NOT_FOUND", () => m05Error("SUBMISSION_NOT_FOUND")],
  ["M05_DRAFT_STALE", () => m05Error("SUBMISSION_DRAFT_STALE")],
  [
    "M05_NOT_OPEN",
    () => m05Error("SUBMISSION_CLOSED", { reason: "ASSIGNMENT_CLOSED" }),
  ],
  ["M05_FILE_NOT_READY", () => m04Error("OBJECT_NOT_READY")],
  ["M05_EMPTY", () => m05Error("SUBMISSION_EMPTY")],
  [
    "M05_RETURNED",
    () => m05Error("SUBMISSION_CLOSED", { reason: "RETURNED_NEEDS_RESUBMIT" }),
  ],
  ["M05_FROZEN GradeRevision", () => m05Error("GRADE_ALREADY_RETURNED")],
  ["M05_FROZEN GradeAttachment", () => m05Error("GRADE_ALREADY_RETURNED")],
  ["M05_FROZEN FinalEvaluation", () => m05Error("GRADE_ALREADY_RETURNED")],
  ["M05_STATE Assignment", () => m05Error("ASSIGNMENT_STATE_INVALID")],
  ["M05_STATE ResubmitRequest", () => m05Error("RESUBMIT_NOT_OPEN")],
];

function errorText(error: unknown) {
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

/** Lỗi ràng buộc M05 → DomainError; null nếu không phải lỗi của M05. */
export function mapM05DatabaseError(error: unknown) {
  if (error instanceof DomainError) return null;
  const unique = uniqueViolation(error);
  if (unique) {
    const match = uniqueIndexCodes.find(([index]) => unique.includes(index));
    return match ? m05Error(match[1]) : null;
  }
  const text = errorText(error);
  return triggerCodes.find(([token]) => text.includes(token))?.[1]() ?? null;
}

/**
 * Bọc MỘT lệnh ghi M05 (bên ngoài transaction, vì trigger hoãn chỉ báo lỗi lúc
 * commit): lớp chặn cuối khi service bỏ sót hoặc hai lệnh chạy đua.
 */
export async function withM05Errors<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    throw mapM05DatabaseError(error) ?? error;
  }
}
