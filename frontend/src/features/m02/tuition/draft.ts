/**
 * Dữ liệu nháp của chính sách thu học phí (Q15) trên form: mọi ô là chuỗi để
 * giữ đúng thứ người dùng gõ, và giữ chung giá trị khi đổi qua lại hình thức.
 * Kiểm tra bằng đúng hàm `checkFeePolicy` của server nên lỗi khớp tuyệt đối.
 */
import {
  checkFeePolicy,
  TUITION_LIMITS,
  type FeeAbsencePolicy,
  type FeeCycle,
  type FeeInstallmentMode,
  type FeeMonthPeriod,
  type FeePolicy,
  type FeeTiming,
  type FeeUnit,
  type TuitionIssue,
} from "@qllh/domain/client";

export type PackageDraft = {
  sessions: string;
  discountPercent: string;
  name: string;
};

export type FeePolicyDraft = {
  installmentMode: FeeInstallmentMode;
  /** Số thứ tự buổi đến hạn của từng đợt (trả góp theo buổi học). */
  installmentLessons: string[];
  /** Khi nào thu tiền (theo buổi, theo tuần, theo tháng). */
  timing: FeeTiming;
  cycle: FeeCycle;
  cycleSessions: string;
  packages: PackageDraft[];
  renewAtRemaining: string;
  absence: FeeAbsencePolicy;
  period: FeeMonthPeriod;
  dueDays: string;
};

export const EMPTY_PACKAGE: PackageDraft = {
  sessions: "",
  discountPercent: "0",
  name: "",
};

export const EMPTY_POLICY_DRAFT: FeePolicyDraft = {
  installmentMode: "MONTHLY",
  installmentLessons: ["1", ""],
  timing: "POSTPAID",
  cycle: "END_OF_MONTH",
  cycleSessions: "",
  packages: [],
  renewAtRemaining: String(TUITION_LIMITS.renewAtRemainingDefault),
  absence: "NOT_CHARGED",
  period: "CLASS_START",
  dueDays: "",
};

const text = (value: number | null) => (value === null ? "" : String(value));

/** Nháp từ chính sách đã lưu (cài đặt lớp, nhân bản). */
export function policyDraftFrom(policy: FeePolicy): FeePolicyDraft {
  const draft: FeePolicyDraft = { ...EMPTY_POLICY_DRAFT };
  switch (policy.unit) {
    case "COURSE":
      draft.installmentMode = policy.installment.mode;
      if (policy.installment.mode === "BY_LESSON")
        draft.installmentLessons = policy.installment.lessons.map(String);
      break;
    case "SESSION":
      draft.timing = policy.timing;
      draft.cycle = policy.cycle;
      draft.cycleSessions = text(policy.cycleSessions);
      draft.packages = policy.packages.map((item) => ({
        sessions: String(item.sessions),
        discountPercent: String(item.discountPercent),
        name: item.name,
      }));
      draft.renewAtRemaining = String(policy.renewAtRemaining);
      draft.absence = policy.absence;
      draft.dueDays = text(policy.dueDays);
      break;
    case "HOUR":
      draft.cycle = policy.cycle;
      draft.cycleSessions = text(policy.cycleSessions);
      draft.dueDays = text(policy.dueDays);
      break;
    case "WEEK":
      draft.timing = policy.timing;
      draft.dueDays = text(policy.dueDays);
      break;
    case "MONTH":
      draft.timing = policy.timing;
      draft.period = policy.period;
      draft.dueDays = text(policy.dueDays);
      break;
  }
  return draft;
}

const num = (value: string) => (value.trim() === "" ? null : Number(value));

/** Chính sách (chưa chuẩn hóa) gửi lên server; server kiểm tra lại bằng `checkFeePolicy`. */
export function feePolicyFromDraft(unit: FeeUnit, draft: FeePolicyDraft) {
  const cycle = {
    cycle: draft.cycle,
    cycleSessions:
      draft.cycle === "EVERY_N_SESSIONS" ? num(draft.cycleSessions) : null,
  };
  const dueDays = num(draft.dueDays);
  switch (unit) {
    case "COURSE":
      return {
        unit,
        installment:
          draft.installmentMode === "MONTHLY"
            ? { mode: "MONTHLY" as const }
            : {
                mode: "BY_LESSON" as const,
                lessons: draft.installmentLessons.map(num),
              },
      };
    case "SESSION":
      return {
        unit,
        timing: draft.timing,
        ...cycle,
        packages: draft.packages.map((item) => ({
          sessions: num(item.sessions),
          discountPercent: num(item.discountPercent) ?? 0,
          name: item.name,
        })),
        renewAtRemaining: num(draft.renewAtRemaining),
        absence: draft.absence,
        dueDays,
      };
    case "HOUR":
      return { unit, ...cycle, dueDays };
    case "WEEK":
      return { unit, timing: draft.timing, dueDays };
    case "MONTH":
      return {
        unit,
        timing: draft.timing,
        period: draft.period,
        dueDays,
      };
  }
}

export type TuitionFieldError =
  | {
      key: "m02TuitionErr_OUT_OF_RANGE";
      values: { min: number; max: number };
    }
  | {
      key: `m02TuitionErr_${Exclude<TuitionIssue["code"], "OUT_OF_RANGE">}`;
      values?: never;
    };

/** Khoảng hợp lệ của một ô theo đường dẫn trong chính sách. */
function rangeOf(path: string): { min: number; max: number } {
  if (path === "cycleSessions")
    return { min: 1, max: TUITION_LIMITS.cycleSessionsMax };
  if (path === "renewAtRemaining")
    return { min: 0, max: TUITION_LIMITS.renewAtRemainingMax };
  if (path === "dueDays") return { min: 0, max: TUITION_LIMITS.dueDaysMax };
  if (path.endsWith(".discountPercent"))
    return { min: 0, max: TUITION_LIMITS.discountPercentMax };
  if (path.startsWith("packages."))
    return { min: 1, max: TUITION_LIMITS.packageSessionsMax };
  if (path.startsWith("installment.lessons."))
    return { min: 1, max: TUITION_LIMITS.installmentLessonMax };
  return { min: 0, max: 0 };
}

/** Lỗi theo đường dẫn (ví dụ `packages.0.sessions`), mỗi ô một lỗi đầu tiên. */
export function tuitionErrors(
  unit: FeeUnit,
  draft: FeePolicyDraft,
): Record<string, TuitionFieldError> {
  const errors: Record<string, TuitionFieldError> = {};
  for (const issue of checkFeePolicy(feePolicyFromDraft(unit, draft)).issues) {
    if (errors[issue.path]) continue;
    errors[issue.path] =
      issue.code === "OUT_OF_RANGE"
        ? { key: "m02TuitionErr_OUT_OF_RANGE", values: rangeOf(issue.path) }
        : { key: `m02TuitionErr_${issue.code}` };
  }
  return errors;
}
