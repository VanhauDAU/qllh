/**
 * Mô tả chính sách thu bằng lời (thẻ Xem lại, cài đặt lớp, chi tiết học viên).
 * Không phụ thuộc React: dùng được với `getTranslations` ở server.
 */
import {
  effectiveDueDays,
  fixedInstallmentCount,
  type FeeChoice,
  type FeePolicy,
} from "@qllh/domain/client";

type Translate = (
  key: string,
  values?: Record<string, string | number>,
) => string;

export type PolicyRow = { label: string; value: string };

export function policyRows(t: Translate, policy: FeePolicy): PolicyRow[] {
  const rows: PolicyRow[] = [
    {
      label: t("m02TuitionUnitQuestion"),
      value: t(`m02TuitionUnit_${policy.unit}`),
    },
  ];
  const due = () => ({
    label: t("m02TuitionDueDays"),
    value: t("m02TuitionDueDaysValue", { days: effectiveDueDays(policy) }),
  });
  switch (policy.unit) {
    case "COURSE":
      rows.push({
        label: t("m02TuitionInstallmentTitle"),
        value:
          policy.installment.mode === "MONTHLY"
            ? t("m02TuitionInstallment_MONTHLY")
            : t("m02TuitionInstallmentByLessonValue", {
                count: fixedInstallmentCount(policy) ?? 0,
                lessons: policy.installment.lessons.join(", "),
              }),
      });
      break;
    case "SESSION":
      rows.push({
        label: t("m02TuitionTimingQuestion"),
        value: t(`m02TuitionTiming_${policy.timing}`),
      });
      if (policy.packages.length)
        rows.push({
          label: t("m02TuitionPackagesRequired"),
          value: policy.packages
            .map(
              (pkg) =>
                pkg.name ||
                t("m02TuitionPackageDefaultName", { sessions: pkg.sessions }),
            )
            .join(", "),
        });
      rows.push({
        label: t("m02TuitionCycleShort"),
        value:
          policy.cycle === "EVERY_N_SESSIONS"
            ? t("m02TuitionCycleEvery", { count: policy.cycleSessions ?? 0 })
            : t(`m02TuitionCycle_${policy.cycle}`),
      });
      rows.push({
        label: t("m02TuitionAbsenceShort"),
        value: t(`m02TuitionAbsence_${policy.absence}`),
      });
      rows.push(due());
      break;
    case "HOUR":
      rows.push({
        label: t("m02TuitionCycleShort"),
        value:
          policy.cycle === "EVERY_N_SESSIONS"
            ? t("m02TuitionCycleEvery", { count: policy.cycleSessions ?? 0 })
            : t(`m02TuitionCycle_${policy.cycle}`),
      });
      rows.push(due());
      break;
    case "WEEK":
    case "MONTH":
      rows.push({
        label: t("m02TuitionTimingQuestion"),
        value: t(`m02TuitionTiming_${policy.timing}`),
      });
      if (policy.unit === "MONTH")
        rows.push({
          label: t("m02TuitionPeriodShort"),
          value: t(`m02TuitionPeriod_${policy.period}`),
        });
      if (policy.timing === "POSTPAID") rows.push(due());
      break;
  }
  return rows;
}

/** Tên gói hiển thị: tên đặt riêng, hoặc “Gói N buổi”. */
export function packageLabel(
  t: Translate,
  pkg: { sessions: number; name: string },
) {
  return (
    pkg.name || t("m02TuitionPackageDefaultName", { sessions: pkg.sessions })
  );
}

/** Lựa chọn của học viên bằng lời, ví dụ “Trả góp 3 đợt”, “Gói 10 buổi”. */
export function feeChoiceText(
  t: Translate,
  policy: FeePolicy,
  choice: FeeChoice | null | undefined,
) {
  if (!choice) return null;
  switch (choice.plan) {
    case "FULL":
      return t("m02TuitionChoice_FULL");
    case "INSTALLMENTS":
      return t("m02TuitionChoice_INSTALLMENTS", { count: choice.count });
    case "POSTPAID":
      return t("m02TuitionChoice_POSTPAID");
    case "PACKAGE": {
      const pkg =
        policy.unit === "SESSION"
          ? policy.packages[choice.packageIndex]
          : undefined;
      return pkg ? packageLabel(t, pkg) : t("m02TuitionChoice_POSTPAID");
    }
  }
}
