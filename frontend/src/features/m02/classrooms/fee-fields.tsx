"use client";

import { useLocale, useTranslations } from "next-intl";
import { CalendarDays, Clock, GraduationCap, Package } from "lucide-react";
import { feeUnits, M02_LIMITS, type FeeUnit } from "@qllh/domain/client";
import { Input } from "@qllh/ui/components/input";
import { cn } from "@qllh/ui/lib/utils";
import { formatFee } from "@/features/m02/admissions/admission-badge";
import { FormField, MoneyInput } from "./form-fields";
import type { FieldError } from "./form-logic";

type FeeDraft = {
  baseFee: string;
  feeUnit: FeeUnit;
  feePackageSessions: string;
};
type FeeField = keyof FeeDraft;

const ICONS = {
  COURSE: GraduationCap,
  MONTH: CalendarDays,
  SESSION: Clock,
  PACKAGE: Package,
} as const satisfies Record<FeeUnit, unknown>;

/**
 * Hình thức tính học phí (nút chọn dạng viên) + số tiền cho một đơn vị đó, kèm ô số
 * buổi khi chọn gói và dòng ước tính để giáo viên kiểm tra nhanh.
 */
export function FeeFields({
  value,
  onChange,
  errors,
  show,
  plannedSessions,
}: {
  value: FeeDraft;
  onChange: (patch: Partial<FeeDraft>, field: FeeField) => void;
  errors: Partial<Record<FeeField, FieldError>>;
  show: (field: FeeField) => boolean;
  /** Số buổi dự kiến của lớp, để ước tính tổng khi tính theo buổi. */
  plannedSessions?: number | null;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const amount = Number(value.baseFee || "0");
  const packageSessions = Number(value.feePackageSessions);

  let estimate: string | null = null;
  if (amount === 0) estimate = t("m02ClassroomsFeeHint");
  else if (value.feeUnit === "SESSION" && plannedSessions)
    estimate = t("m02ClassroomsFeeEstimateSessions", {
      count: plannedSessions,
      total: formatFee(amount * plannedSessions, locale),
    });
  else if (
    value.feeUnit === "PACKAGE" &&
    Number.isInteger(packageSessions) &&
    packageSessions >= 1 &&
    packageSessions <= M02_LIMITS.feePackageSessionsMax
  )
    estimate = t("m02ClassroomsFeeEstimatePerSession", {
      fee: formatFee(Math.round(amount / packageSessions), locale),
    });

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <FormField className="sm:col-span-2" label={t("m02ClassroomsFeeUnit")}>
        {(props, labelId) => (
          <div className="grid gap-1.5">
            <div
              id={props.id}
              role="radiogroup"
              aria-labelledby={labelId}
              aria-describedby={`${props.id}-unit-hint`}
              className="flex flex-wrap gap-2"
            >
              {feeUnits.map((unit) => {
                const Icon = ICONS[unit];
                const selected = value.feeUnit === unit;
                return (
                  <button
                    key={unit}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => onChange({ feeUnit: unit }, "feeUnit")}
                    className={cn(
                      "inline-flex min-h-10 items-center gap-1.5 rounded-full border px-4 text-sm font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                      selected
                        ? "border-primary bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:bg-muted hover:text-foreground",
                    )}
                  >
                    <Icon aria-hidden className="size-4" />
                    {t(`m02ClassroomsFeeUnit_${unit}`)}
                  </button>
                );
              })}
            </div>
            <p
              id={`${props.id}-unit-hint`}
              className="text-xs text-muted-foreground"
            >
              {t(`m02ClassroomsFeeUnitHint_${value.feeUnit}`)}
            </p>
          </div>
        )}
      </FormField>
      <FormField
        className={value.feeUnit === "PACKAGE" ? undefined : "sm:col-span-2"}
        label={t(`m02ClassroomsFeeAmount_${value.feeUnit}`)}
        error={errors.baseFee}
        show={show("baseFee")}
      >
        {(props) => (
          <MoneyInput
            {...props}
            value={value.baseFee}
            onChange={(digits) => onChange({ baseFee: digits }, "baseFee")}
          />
        )}
      </FormField>
      {value.feeUnit === "PACKAGE" && (
        <FormField
          label={t("m02ClassroomsFeePackageSessions")}
          error={errors.feePackageSessions}
          show={show("feePackageSessions")}
        >
          {(props) => (
            <Input
              {...props}
              type="number"
              inputMode="numeric"
              min={1}
              max={M02_LIMITS.feePackageSessionsMax}
              value={value.feePackageSessions}
              onChange={(event) =>
                onChange(
                  {
                    feePackageSessions: event.target.value.replace(/\D/g, ""),
                  },
                  "feePackageSessions",
                )
              }
            />
          )}
        </FormField>
      )}
      {estimate && (
        <p
          aria-live="polite"
          className="text-xs text-muted-foreground sm:col-span-2"
        >
          {estimate}
        </p>
      )}
    </div>
  );
}
