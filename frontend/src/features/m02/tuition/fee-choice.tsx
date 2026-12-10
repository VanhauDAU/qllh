"use client";

import { useLocale, useTranslations } from "next-intl";
import {
  defaultFeeChoice,
  fixedInstallmentCount,
  packagePrice,
  TUITION_LIMITS,
  type FeeChoice,
  type FeePolicy,
} from "@qllh/domain/client";
import {
  NativeSelect,
  NativeSelectOption,
} from "@qllh/ui/components/native-select";
import { formatFee } from "@/features/m02/admissions/admission-badge";
import { packageLabel } from "./summary";

export { feeChoiceText, packageLabel } from "./summary";

type Translate = (
  key: string,
  values?: Record<string, string | number>,
) => string;

const encode = (choice: FeeChoice) =>
  choice.plan === "INSTALLMENTS"
    ? `INSTALLMENTS:${choice.count}`
    : choice.plan === "PACKAGE"
      ? `PACKAGE:${choice.packageIndex}`
      : choice.plan;

function decode(value: string): FeeChoice {
  const [plan, number] = value.split(":");
  if (plan === "INSTALLMENTS")
    return { plan: "INSTALLMENTS", count: Number(number) };
  if (plan === "PACKAGE")
    return { plan: "PACKAGE", packageIndex: Number(number) };
  return { plan: plan === "POSTPAID" ? "POSTPAID" : "FULL" };
}

/** Các lựa chọn hợp lệ của một chính sách (rỗng nếu hình thức không có lựa chọn). */
export function choiceOptions(
  t: Translate,
  locale: string,
  policy: FeePolicy,
  baseFee: string | number | bigint,
): { choice: FeeChoice; label: string }[] {
  if (policy.unit === "COURSE") {
    const fixed = fixedInstallmentCount(policy);
    const counts = fixed
      ? [fixed]
      : Array.from(
          {
            length:
              TUITION_LIMITS.installmentsMax -
              TUITION_LIMITS.installmentsMin +
              1,
          },
          (_, index) => index + TUITION_LIMITS.installmentsMin,
        );
    return [
      { choice: { plan: "FULL" }, label: t("m02TuitionChoice_FULL") },
      ...counts.map((count) => ({
        choice: { plan: "INSTALLMENTS" as const, count },
        label: t("m02TuitionChoice_INSTALLMENTS", { count }),
      })),
    ];
  }
  if (policy.unit === "SESSION")
    return [
      ...policy.packages.map((pkg, packageIndex) => ({
        choice: { plan: "PACKAGE" as const, packageIndex },
        label: t("m02TuitionChoice_PACKAGE", {
          name: packageLabel(t, pkg),
          fee: formatFee(packagePrice(BigInt(baseFee), pkg), locale),
        }),
      })),
      { choice: { plan: "POSTPAID" }, label: t("m02TuitionChoice_POSTPAID") },
    ];
  return [];
}

/**
 * Chọn cách đóng cho một học viên khi mời/thêm/duyệt (Q15). Hình thức không có
 * lựa chọn (giờ, tuần, tháng) thì không hiện gì.
 */
export function FeeChoicePicker({
  policy,
  baseFee,
  value,
  onChange,
  id,
  label,
  className,
}: {
  policy: FeePolicy;
  baseFee: string | number | bigint;
  value: FeeChoice | null;
  onChange: (choice: FeeChoice) => void;
  id?: string;
  /** Nhãn trợ năng khi không có `<label>` bên ngoài. */
  label?: string;
  className?: string;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const options = choiceOptions(t, locale, policy, baseFee);
  if (!options.length) return null;
  const current = value ?? defaultFeeChoice(policy);
  return (
    <NativeSelect
      id={id}
      aria-label={label}
      className={className}
      value={current ? encode(current) : ""}
      onChange={(event) => onChange(decode(event.target.value))}
    >
      {options.map((option) => (
        <NativeSelectOption
          key={encode(option.choice)}
          value={encode(option.choice)}
        >
          {option.label}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  );
}

/** Có cần hỏi lựa chọn cho chính sách này không. */
export function hasFeeChoice(policy: FeePolicy) {
  return policy.unit === "COURSE" || policy.unit === "SESSION";
}
