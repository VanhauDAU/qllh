/**
 * Chính sách thu học phí của lớp (M02 Q15, chủ dự án duyệt 10/12/2026).
 *
 * Lớp khai báo hình thức (`unit`) + số tiền cho một đơn vị (`baseFee`) + chính
 * sách thu (`FeePolicy`). Mỗi lời mời/khoản phải thu chụp lại chính sách và lựa
 * chọn của học viên (`FeeChoice`, giáo viên chọn khi mời/thêm). Đây chỉ là cấu
 * hình: sinh hóa đơn, đợt thu, nhắc hạn, trừ buổi thuộc M06 và phải đọc đúng
 * các quy tắc ghi ở docs/02-tong-quan/m02-thiet-ke-chi-tiet.md mục 8.10.
 *
 * Hàm thuần, không zod: dùng được ở cả server lẫn component client.
 */
import { feeUnits, type FeeUnit } from "./constants";

/** Mặc định khi học viên nhập học: đóng sau theo kỳ hay đóng trước. */
export const feeTimings = ["POSTPAID", "PREPAID"] as const;
export type FeeTiming = (typeof feeTimings)[number];

/** Kỳ gửi hóa đơn cho học viên đóng sau (theo buổi, theo giờ). */
export const feeCycles = [
  "EVERY_N_SESSIONS",
  "END_OF_MONTH",
  "UNTIL_PAID",
] as const;
export type FeeCycle = (typeof feeCycles)[number];

/** Buổi vắng có bị tính/trừ không (theo buổi). Buổi lớp hủy không bao giờ tính. */
export const feeAbsencePolicies = [
  "NOT_CHARGED",
  "UNEXCUSED_CHARGED",
  "ALL_CHARGED",
] as const;
export type FeeAbsencePolicy = (typeof feeAbsencePolicies)[number];

/** Mỗi kỳ học phí tháng bắt đầu từ đâu. */
export const feeMonthPeriods = [
  "CLASS_START",
  "CALENDAR",
  "STUDENT_START",
] as const;
export type FeeMonthPeriod = (typeof feeMonthPeriods)[number];

/** Lịch đóng khi học viên trọn khóa chọn trả góp. */
export const feeInstallmentModes = ["MONTHLY", "BY_LESSON"] as const;
export type FeeInstallmentMode = (typeof feeInstallmentModes)[number];

export const TUITION_LIMITS = {
  cycleSessionsMax: 100,
  packagesMax: 10,
  packageSessionsMax: 200,
  packageNameMax: 60,
  discountPercentMax: 99,
  renewAtRemainingMax: 50,
  renewAtRemainingDefault: 2,
  dueDaysMax: 60,
  /** Hạn đóng mặc định của trung tâm khi lớp để trống (M06 có thể cho đổi). */
  dueDaysDefault: 5,
  installmentsMin: 2,
  installmentsMax: 12,
  installmentLessonMax: 500,
} as const;

export type FeePackage = {
  sessions: number;
  discountPercent: number;
  /** Để trống thì hiển thị “Gói N buổi”. */
  name: string;
};

export type CourseInstallment =
  { mode: "MONTHLY" } | { mode: "BY_LESSON"; lessons: number[] };

export type FeePolicy =
  | { unit: "COURSE"; installment: CourseInstallment }
  | {
      unit: "SESSION";
      timing: FeeTiming;
      cycle: FeeCycle;
      cycleSessions: number | null;
      packages: FeePackage[];
      renewAtRemaining: number;
      absence: FeeAbsencePolicy;
      dueDays: number | null;
    }
  | {
      unit: "HOUR";
      cycle: FeeCycle;
      cycleSessions: number | null;
      dueDays: number | null;
    }
  | { unit: "WEEK"; timing: FeeTiming; dueDays: number | null }
  | {
      unit: "MONTH";
      timing: FeeTiming;
      period: FeeMonthPeriod;
      dueDays: number | null;
    };

export type FeePolicyOf<U extends FeeUnit> = Extract<FeePolicy, { unit: U }>;

/** Lựa chọn của từng học viên; `null` với hình thức không có lựa chọn. */
export type FeeChoice =
  | { plan: "FULL" }
  | { plan: "INSTALLMENTS"; count: number }
  | { plan: "POSTPAID" }
  | { plan: "PACKAGE"; packageIndex: number };

export type TuitionIssue = {
  /** Đường dẫn trong chính sách, ví dụ `cycleSessions`, `packages.0.sessions`. */
  path: string;
  code:
    | "REQUIRED"
    | "OUT_OF_RANGE"
    | "INVALID"
    | "PACKAGE_REQUIRED"
    | "TOO_MANY"
    | "LESSON_FIRST"
    | "LESSON_ORDER"
    | "TOO_LONG";
};

export function defaultFeePolicy(unit: FeeUnit): FeePolicy {
  switch (unit) {
    case "COURSE":
      return { unit, installment: { mode: "MONTHLY" } };
    case "SESSION":
      return {
        unit,
        timing: "POSTPAID",
        cycle: "END_OF_MONTH",
        cycleSessions: null,
        packages: [],
        renewAtRemaining: TUITION_LIMITS.renewAtRemainingDefault,
        absence: "NOT_CHARGED",
        dueDays: null,
      };
    case "HOUR":
      return {
        unit,
        cycle: "END_OF_MONTH",
        cycleSessions: null,
        dueDays: null,
      };
    case "WEEK":
      return { unit, timing: "POSTPAID", dueDays: null };
    case "MONTH":
      return { unit, timing: "POSTPAID", period: "CLASS_START", dueDays: null };
  }
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function pick<T extends string>(
  list: readonly T[],
  value: unknown,
): T | undefined {
  return list.includes(value as T) ? (value as T) : undefined;
}

/**
 * Kiểm tra và chuẩn hóa chính sách thu: chỉ giữ các khóa của đúng hình thức,
 * cắt khoảng trắng tên gói, bỏ giá trị không áp dụng (ví dụ hạn đóng khi đóng
 * trước theo tuần/tháng). Trả `value` khi không có lỗi.
 */
export function checkFeePolicy(raw: unknown): {
  value?: FeePolicy;
  issues: TuitionIssue[];
} {
  const issues: TuitionIssue[] = [];
  if (!isObject(raw)) return { issues: [{ path: "unit", code: "REQUIRED" }] };
  const unit = pick(feeUnits, raw.unit);
  if (!unit) return { issues: [{ path: "unit", code: "INVALID" }] };

  const int = (
    path: string,
    value: unknown,
    min: number,
    max: number,
    options: { optional?: boolean } = {},
  ): number | null => {
    if (value === null || value === undefined || value === "") {
      if (!options.optional) issues.push({ path, code: "REQUIRED" });
      return null;
    }
    if (typeof value !== "number" || !Number.isInteger(value)) {
      issues.push({ path, code: "INVALID" });
      return null;
    }
    if (value < min || value > max) {
      issues.push({ path, code: "OUT_OF_RANGE" });
      return null;
    }
    return value;
  };
  const choose = <T extends string>(
    path: string,
    list: readonly T[],
    value: unknown,
  ): T => {
    const picked = pick(list, value);
    if (!picked) issues.push({ path, code: "REQUIRED" });
    return picked ?? list[0]!;
  };
  const dueDays = (value: unknown) =>
    int("dueDays", value, 0, TUITION_LIMITS.dueDaysMax, { optional: true });
  const cycle = () => {
    const picked = choose("cycle", feeCycles, raw.cycle);
    const sessions =
      picked === "EVERY_N_SESSIONS"
        ? int(
            "cycleSessions",
            raw.cycleSessions,
            1,
            TUITION_LIMITS.cycleSessionsMax,
          )
        : null;
    return { cycle: picked, cycleSessions: sessions };
  };

  let value: FeePolicy;
  switch (unit) {
    case "COURSE": {
      const installment = isObject(raw.installment) ? raw.installment : {};
      const mode = choose(
        "installment.mode",
        feeInstallmentModes,
        installment.mode,
      );
      if (mode === "MONTHLY") {
        value = { unit, installment: { mode } };
        break;
      }
      const rawLessons = Array.isArray(installment.lessons)
        ? installment.lessons
        : [];
      if (rawLessons.length < TUITION_LIMITS.installmentsMin)
        issues.push({ path: "installment.lessons", code: "REQUIRED" });
      if (rawLessons.length > TUITION_LIMITS.installmentsMax)
        issues.push({ path: "installment.lessons", code: "TOO_MANY" });
      const lessons = rawLessons.map(
        (lesson, index) =>
          int(
            `installment.lessons.${index}`,
            lesson,
            1,
            TUITION_LIMITS.installmentLessonMax,
          ) ?? 0,
      );
      if (lessons[0] !== undefined && lessons[0] !== 0 && lessons[0] !== 1)
        issues.push({ path: "installment.lessons.0", code: "LESSON_FIRST" });
      lessons.forEach((lesson, index) => {
        if (
          index > 0 &&
          lesson &&
          lessons[index - 1] &&
          lesson <= lessons[index - 1]!
        )
          issues.push({
            path: `installment.lessons.${index}`,
            code: "LESSON_ORDER",
          });
      });
      value = { unit, installment: { mode, lessons } };
      break;
    }
    case "SESSION": {
      const timing = choose("timing", feeTimings, raw.timing);
      const rawPackages = Array.isArray(raw.packages) ? raw.packages : [];
      if (rawPackages.length > TUITION_LIMITS.packagesMax)
        issues.push({ path: "packages", code: "TOO_MANY" });
      if (timing === "PREPAID" && rawPackages.length === 0)
        issues.push({ path: "packages", code: "PACKAGE_REQUIRED" });
      const packages = rawPackages.map((item, index): FeePackage => {
        const entry = isObject(item) ? item : {};
        const name = typeof entry.name === "string" ? entry.name.trim() : "";
        if (name.length > TUITION_LIMITS.packageNameMax)
          issues.push({ path: `packages.${index}.name`, code: "TOO_LONG" });
        return {
          sessions:
            int(
              `packages.${index}.sessions`,
              entry.sessions,
              1,
              TUITION_LIMITS.packageSessionsMax,
            ) ?? 0,
          discountPercent:
            int(
              `packages.${index}.discountPercent`,
              entry.discountPercent ?? 0,
              0,
              TUITION_LIMITS.discountPercentMax,
            ) ?? 0,
          name,
        };
      });
      value = {
        unit,
        timing,
        ...cycle(),
        packages,
        renewAtRemaining:
          int(
            "renewAtRemaining",
            raw.renewAtRemaining ?? TUITION_LIMITS.renewAtRemainingDefault,
            0,
            TUITION_LIMITS.renewAtRemainingMax,
          ) ?? 0,
        absence: choose("absence", feeAbsencePolicies, raw.absence),
        dueDays: dueDays(raw.dueDays),
      };
      break;
    }
    case "HOUR":
      value = { unit, ...cycle(), dueDays: dueDays(raw.dueDays) };
      break;
    case "WEEK": {
      const timing = choose("timing", feeTimings, raw.timing);
      value = {
        unit,
        timing,
        dueDays: timing === "POSTPAID" ? dueDays(raw.dueDays) : null,
      };
      break;
    }
    case "MONTH": {
      const timing = choose("timing", feeTimings, raw.timing);
      value = {
        unit,
        timing,
        period: choose("period", feeMonthPeriods, raw.period),
        dueDays: timing === "POSTPAID" ? dueDays(raw.dueDays) : null,
      };
      break;
    }
  }
  return issues.length ? { issues } : { value, issues };
}

/** Đọc chính sách đã lưu; dữ liệu hỏng (không nên có) thì dùng mặc định. */
export function storedFeePolicy(raw: unknown, unit: FeeUnit): FeePolicy {
  const { value } = checkFeePolicy(raw);
  return value && value.unit === unit ? value : defaultFeePolicy(unit);
}

/** So sánh hai chính sách đã chuẩn hóa. */
export function sameFeePolicy(a: FeePolicy, b: FeePolicy) {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Lựa chọn mặc định cho học viên mới: đóng một lần / theo `timing` của lớp. */
export function defaultFeeChoice(policy: FeePolicy): FeeChoice | null {
  if (policy.unit === "COURSE") return { plan: "FULL" };
  if (policy.unit === "SESSION")
    return policy.timing === "PREPAID" && policy.packages.length
      ? { plan: "PACKAGE", packageIndex: 0 }
      : { plan: "POSTPAID" };
  return null;
}

/** Số đợt cố định khi trả góp theo buổi; `null` nếu học viên tự chọn số đợt. */
export function fixedInstallmentCount(policy: FeePolicy) {
  return policy.unit === "COURSE" && policy.installment.mode === "BY_LESSON"
    ? policy.installment.lessons.length
    : null;
}

/**
 * Kiểm tra lựa chọn của học viên theo chính sách. Không gửi thì lấy mặc định.
 * Trả `null` khi hợp lệ nhưng hình thức không có lựa chọn; `undefined` khi sai.
 */
export function resolveFeeChoice(
  policy: FeePolicy,
  raw: unknown,
): FeeChoice | null | undefined {
  if (raw === undefined || raw === null) return defaultFeeChoice(policy);
  if (!isObject(raw)) return undefined;
  if (policy.unit === "COURSE") {
    if (raw.plan === "FULL") return { plan: "FULL" };
    if (raw.plan !== "INSTALLMENTS") return undefined;
    const fixed = fixedInstallmentCount(policy);
    const count = raw.count ?? fixed;
    if (
      typeof count !== "number" ||
      !Number.isInteger(count) ||
      (fixed !== null
        ? count !== fixed
        : count < TUITION_LIMITS.installmentsMin ||
          count > TUITION_LIMITS.installmentsMax)
    )
      return undefined;
    return { plan: "INSTALLMENTS", count };
  }
  if (policy.unit === "SESSION") {
    if (raw.plan === "POSTPAID") return { plan: "POSTPAID" };
    if (raw.plan !== "PACKAGE") return undefined;
    const index = raw.packageIndex;
    if (
      typeof index !== "number" ||
      !Number.isInteger(index) ||
      index < 0 ||
      index >= policy.packages.length
    )
      return undefined;
    return { plan: "PACKAGE", packageIndex: index };
  }
  return null;
}

/** Đọc lựa chọn đã lưu; hỏng thì dùng mặc định. */
export function storedFeeChoice(policy: FeePolicy, raw: unknown) {
  return resolveFeeChoice(policy, raw) ?? defaultFeeChoice(policy);
}

/**
 * Giá một gói = giá mỗi buổi × số buổi × (100 − giảm%) / 100, làm tròn tới
 * đồng. BigInt để không mất chính xác với số tiền 15 chữ số.
 */
export function packagePrice(
  perSession: bigint | string | number,
  pkg: Pick<FeePackage, "sessions" | "discountPercent">,
) {
  const total =
    BigInt(perSession) *
    BigInt(pkg.sessions) *
    BigInt(100 - pkg.discountPercent);
  return (total + 50n) / 100n;
}

/** Hạn đóng sau ngày cuối kỳ (ngày), áp mặc định trung tâm khi lớp để trống. */
export function effectiveDueDays(policy: FeePolicy) {
  return "dueDays" in policy && policy.dueDays !== null
    ? policy.dueDays
    : TUITION_LIMITS.dueDaysDefault;
}
