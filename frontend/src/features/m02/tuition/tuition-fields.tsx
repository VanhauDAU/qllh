"use client";

import { useId, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Lightbulb, Plus, X } from "lucide-react";
import {
  feeAbsencePolicies,
  feeCycles,
  feeMonthPeriods,
  feeTimings,
  feeUnits,
  packagePrice,
  TUITION_LIMITS,
  type FeeUnit,
} from "@qllh/domain/client";
import { Button } from "@qllh/ui/components/button";
import { Input } from "@qllh/ui/components/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@qllh/ui/components/native-select";
import { cn } from "@qllh/ui/lib/utils";
import { formatFee } from "@/features/m02/admissions/admission-badge";
import {
  ChoiceCards,
  FormField,
  MoneyInput,
  NumberInput,
} from "../classrooms/form-fields";
import type { FieldError } from "../classrooms/form-logic";
import {
  EMPTY_PACKAGE,
  tuitionErrors,
  type FeePolicyDraft,
  type PackageDraft,
} from "./draft";
import { tuitionExample } from "./example";

export type TuitionDraft = {
  baseFee: string;
  feeUnit: FeeUnit;
  feePolicy: FeePolicyDraft;
};
type Field = keyof TuitionDraft;

/**
 * Bước Học phí (Q15): chọn cách học viên đóng phí, mức phí cho một đơn vị và
 * chính sách thu riêng của từng hình thức, kèm ví dụ cụ thể để giáo viên kiểm
 * tra. Mọi giá trị giữ nguyên khi đổi qua lại hình thức.
 */
export function TuitionFields({
  value,
  onChange,
  errors,
  show,
  startDate,
  plannedSessions,
}: {
  value: TuitionDraft;
  onChange: (patch: Partial<TuitionDraft>, field: Field) => void;
  errors: Partial<Record<Field, FieldError>>;
  show: (field: Field) => boolean;
  /** Ngày bắt đầu lớp ("YYYY-MM-DD"), để ví dụ dùng ngày thật. */
  startDate?: string;
  plannedSessions?: number | null;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const unitLabel = useId();
  const policy = value.feePolicy;
  const unit = value.feeUnit;
  const policyErrors = show("feePolicy") ? tuitionErrors(unit, policy) : {};
  const setPolicy = (patch: Partial<FeePolicyDraft>) =>
    onChange({ feePolicy: { ...policy, ...patch } }, "feePolicy");
  const amount = Number(value.baseFee || "0");
  const example = tuitionExample(t, locale, unit, policy, {
    startDate,
    amount,
  });

  const timingOptions = feeTimings.map((timing) => ({
    value: timing,
    label: t(`m02TuitionTiming_${timing}`),
    hint:
      unit === "SESSION" || unit === "WEEK" || unit === "MONTH"
        ? t(`m02TuitionTimingHint_${unit}_${timing}`)
        : undefined,
  }));
  const cycleCards = (
    <PolicyBlock title={t("m02TuitionCycleQuestion")}>
      {(labelId) => (
        <ChoiceCards
          labelledBy={labelId}
          columns={3}
          value={policy.cycle}
          onChange={(cycle) => setPolicy({ cycle })}
          options={feeCycles.map((cycle) => ({
            value: cycle,
            label: t(`m02TuitionCycle_${cycle}`),
            hint: t(`m02TuitionCycleHint_${cycle}`),
          }))}
        />
      )}
    </PolicyBlock>
  );
  const cycleSessions = policy.cycle === "EVERY_N_SESSIONS" && (
    <FormField
      className="max-w-56"
      label={t("m02TuitionCycleSessions")}
      hint={t("m02TuitionCycleSessionsHint")}
      error={policyErrors.cycleSessions}
    >
      {(props) => (
        <NumberInput
          {...props}
          suffix={t("m02TuitionSuffixSessions")}
          placeholder="8"
          value={policy.cycleSessions}
          onChange={(cycleSessions) => setPolicy({ cycleSessions })}
        />
      )}
    </FormField>
  );
  const dueDays = (
    <DueDaysField
      value={policy.dueDays}
      error={policyErrors.dueDays}
      onChange={(dueDays) => setPolicy({ dueDays })}
    />
  );
  const money = (
    <FormField
      className="max-w-sm"
      label={t(`m02TuitionAmount_${unit}`)}
      hint={
        amount === 0
          ? t("m02TuitionFreeHint")
          : unit === "COURSE" || unit === "SESSION"
            ? (estimateText(t, locale, unit, amount, plannedSessions) ??
              t(`m02TuitionAmountHint_${unit}`))
            : t(`m02TuitionAmountHint_${unit}`)
      }
      error={errors.baseFee}
      show={show("baseFee")}
    >
      {(props) => (
        <MoneyInput
          {...props}
          suffix={t(`m02TuitionSuffix_${unit}`)}
          value={value.baseFee}
          onChange={(baseFee) => onChange({ baseFee }, "baseFee")}
        />
      )}
    </FormField>
  );

  return (
    <div className="grid gap-5">
      <div className="grid gap-2">
        <span id={unitLabel} className="text-sm font-medium">
          {t("m02TuitionUnitQuestion")}
        </span>
        <div
          role="radiogroup"
          aria-labelledby={unitLabel}
          className="flex gap-1 overflow-x-auto rounded-xl bg-muted p-1"
        >
          {feeUnits.map((item) => (
            <button
              key={item}
              type="button"
              role="radio"
              aria-checked={unit === item}
              onClick={() => onChange({ feeUnit: item }, "feeUnit")}
              className={cn(
                "min-h-10 flex-1 rounded-lg px-3 text-sm font-medium whitespace-nowrap transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                unit === item
                  ? "bg-card text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {t(`m02TuitionUnit_${item}`)}
            </button>
          ))}
        </div>
      </div>

      {unit === "COURSE" && (
        <>
          {money}
          <PolicyBlock
            title={t("m02TuitionInstallmentTitle")}
            hint={t("m02TuitionInstallmentHint")}
          >
            {(labelId) => (
              <ChoiceCards
                labelledBy={labelId}
                value={policy.installmentMode}
                onChange={(installmentMode) => setPolicy({ installmentMode })}
                options={(["MONTHLY", "BY_LESSON"] as const).map((mode) => ({
                  value: mode,
                  label: t(`m02TuitionInstallment_${mode}`),
                  hint: t(`m02TuitionInstallmentModeHint_${mode}`),
                }))}
              />
            )}
          </PolicyBlock>
          {policy.installmentMode === "BY_LESSON" ? (
            <InstallmentLessons
              lessons={policy.installmentLessons}
              errors={policyErrors}
              amount={amount}
              onChange={(installmentLessons) =>
                setPolicy({ installmentLessons })
              }
            />
          ) : (
            <p className="text-xs text-muted-foreground">
              {t("m02TuitionInstallmentMonthlyNote")}
            </p>
          )}
        </>
      )}

      {unit === "SESSION" && (
        <>
          <PolicyBlock title={t("m02TuitionTimingQuestion")}>
            {(labelId) => (
              <ChoiceCards
                labelledBy={labelId}
                value={policy.timing}
                onChange={(timing) => setPolicy({ timing })}
                options={timingOptions}
              />
            )}
          </PolicyBlock>
          {policy.timing === "POSTPAID" && cycleCards}
          {policy.timing === "POSTPAID" && cycleSessions}
          {money}
          <Packages
            packages={policy.packages}
            required={policy.timing === "PREPAID"}
            perSession={value.baseFee}
            errors={policyErrors}
            onChange={(packages) => setPolicy({ packages })}
          />
          <FormField
            className="max-w-sm"
            label={t("m02TuitionAbsenceQuestion")}
            hint={t("m02TuitionAbsenceHint")}
          >
            {(props) => (
              <NativeSelect
                {...props}
                className="w-full"
                value={policy.absence}
                onChange={(event) =>
                  setPolicy({
                    absence: event.target
                      .value as FeePolicyDraft["absence"],
                  })
                }
              >
                {feeAbsencePolicies.map((item) => (
                  <NativeSelectOption key={item} value={item}>
                    {t(`m02TuitionAbsence_${item}`)}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            )}
          </FormField>
          <Example lines={example} />
          {policy.timing === "PREPAID" ? (
            <>
              <Disclosure
                label={t("m02TuitionRenewChange")}
                open={
                  policy.renewAtRemaining !==
                    String(TUITION_LIMITS.renewAtRemainingDefault) ||
                  Boolean(policyErrors.renewAtRemaining)
                }
              >
                <FormField
                  className="max-w-56"
                  label={t("m02TuitionRenewAt")}
                  hint={t("m02TuitionRenewAtHint")}
                  error={policyErrors.renewAtRemaining}
                >
                  {(props) => (
                    <NumberInput
                      {...props}
                      maxLength={2}
                      suffix={t("m02TuitionSuffixSessions")}
                      value={policy.renewAtRemaining}
                      onChange={(renewAtRemaining) =>
                        setPolicy({ renewAtRemaining })
                      }
                    />
                  )}
                </FormField>
              </Disclosure>
              <section className="grid gap-4 rounded-xl border border-dashed p-4">
                <h3 className="text-sm font-semibold">
                  {t("m02TuitionPostpaidSection")}
                </h3>
                {cycleCards}
                {cycleSessions}
                {dueDays}
              </section>
            </>
          ) : (
            dueDays
          )}
        </>
      )}

      {unit === "HOUR" && (
        <>
          {cycleCards}
          {cycleSessions}
          {money}
          <Example lines={example} />
          {dueDays}
        </>
      )}

      {(unit === "WEEK" || unit === "MONTH") && (
        <>
          <PolicyBlock title={t("m02TuitionTimingQuestion")}>
            {(labelId) => (
              <ChoiceCards
                labelledBy={labelId}
                value={policy.timing}
                onChange={(timing) => setPolicy({ timing })}
                options={timingOptions}
              />
            )}
          </PolicyBlock>
          {unit === "MONTH" && (
            <PolicyBlock title={t("m02TuitionPeriodQuestion")}>
              {(labelId) => (
                <ChoiceCards
                  labelledBy={labelId}
                  columns={3}
                  value={policy.period}
                  onChange={(period) => setPolicy({ period })}
                  options={feeMonthPeriods.map((period) => ({
                    value: period,
                    label: t(`m02TuitionPeriod_${period}`),
                    hint: t(`m02TuitionPeriodHint_${period}`),
                  }))}
                />
              )}
            </PolicyBlock>
          )}
          {money}
          <Example
            lines={example}
            note={
              policy.timing === "POSTPAID"
                ? t("m02TuitionOnlyHeldLessons")
                : undefined
            }
          />
          {policy.timing === "POSTPAID" && dueDays}
        </>
      )}
    </div>
  );
}

function estimateText(
  t: ReturnType<typeof useTranslations>,
  locale: string,
  unit: "COURSE" | "SESSION",
  amount: number,
  plannedSessions?: number | null,
) {
  if (!plannedSessions) return null;
  if (unit === "SESSION")
    return t("m02TuitionEstimateSessions", {
      count: plannedSessions,
      total: formatFee(amount * plannedSessions, locale),
    });
  return t("m02TuitionEstimatePerSession", {
    fee: formatFee(Math.round(amount / plannedSessions), locale),
  });
}

function PolicyBlock({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: (labelId: string) => React.ReactNode;
}) {
  const id = useId();
  return (
    <div className="grid gap-2">
      <div className="grid gap-0.5">
        <span id={id} className="text-sm font-medium">
          {title}
        </span>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </div>
      {children(id)}
    </div>
  );
}

/** Khung ví dụ cụ thể (ngày thật) cho chính sách đang chọn. */
function Example({ lines, note }: { lines: string[]; note?: string }) {
  const t = useTranslations();
  if (!lines.length) return null;
  return (
    <section
      aria-live="polite"
      className="grid gap-1 rounded-xl border border-primary/20 bg-primary/5 p-3 text-sm"
    >
      <h3 className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-primary uppercase">
        <Lightbulb aria-hidden className="size-3.5" />
        {t("m02TuitionExample")}
      </h3>
      {lines.map((line) => (
        <p key={line}>{line}</p>
      ))}
      {note && <p className="text-xs text-muted-foreground">{note}</p>}
    </section>
  );
}

/** Phần ít khi đổi: ẩn sau một nút, tự mở khi đã có giá trị khác mặc định/lỗi. */
function Disclosure({
  label,
  open,
  children,
}: {
  label: string;
  open: boolean;
  children: React.ReactNode;
}) {
  const [expanded, setExpanded] = useState(open);
  if (expanded || open) return <>{children}</>;
  return (
    <Button
      type="button"
      variant="link"
      size="sm"
      className="justify-self-start px-0"
      aria-expanded={false}
      onClick={() => setExpanded(true)}
    >
      {label}
    </Button>
  );
}

function DueDaysField({
  value,
  error,
  onChange,
}: {
  value: string;
  error?: FieldError;
  onChange: (value: string) => void;
}) {
  const t = useTranslations();
  return (
    <Disclosure
      label={t("m02TuitionDueDaysChange")}
      open={value !== "" || Boolean(error)}
    >
      <FormField
        className="max-w-56"
        label={t("m02TuitionDueDays")}
        hint={t("m02TuitionDueDaysHint", {
          days: TUITION_LIMITS.dueDaysDefault,
        })}
        error={error}
      >
        {(props) => (
          <NumberInput
            {...props}
            maxLength={2}
            suffix={t("m02TuitionSuffixDays")}
            placeholder={String(TUITION_LIMITS.dueDaysDefault)}
            value={value}
            onChange={onChange}
          />
        )}
      </FormField>
    </Disclosure>
  );
}

/** Trả góp theo buổi học: mỗi đợt đến hạn ở buổi thứ N; đợt 1 luôn ở buổi 1. */
function InstallmentLessons({
  lessons,
  errors,
  amount,
  onChange,
}: {
  lessons: string[];
  errors: Record<string, FieldError>;
  amount: number;
  onChange: (lessons: string[]) => void;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const each =
    amount > 0 && lessons.length
      ? formatFee(Math.ceil(amount / lessons.length), locale)
      : null;
  return (
    <div className="grid gap-2">
      <ol className="grid gap-2">
        {lessons.map((lesson, index) => {
          const error = errors[`installment.lessons.${index}`];
          return (
            <li key={index} className="grid gap-1">
              <div className="flex items-center gap-2">
                <span className="w-16 shrink-0 text-sm text-muted-foreground">
                  {t("m02TuitionInstallmentNo", { index: index + 1 })}
                </span>
                <NumberInput
                  id={`installment-${index}`}
                  className="w-40"
                  aria-label={t("m02TuitionInstallmentLessonLabel", {
                    index: index + 1,
                  })}
                  aria-invalid={error ? true : undefined}
                  suffix={t("m02TuitionInstallmentLessonSuffix")}
                  value={lesson}
                  disabled={index === 0}
                  onChange={(next) =>
                    onChange(
                      lessons.map((item, at) => (at === index ? next : item)),
                    )
                  }
                />
                {index >= TUITION_LIMITS.installmentsMin && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-11"
                    aria-label={t("m02TuitionRemoveInstallment", {
                      index: index + 1,
                    })}
                    onClick={() =>
                      onChange(lessons.filter((_, at) => at !== index))
                    }
                  >
                    <X aria-hidden />
                  </Button>
                )}
              </div>
              {error && (
                <p className="pl-[4.5rem] text-xs text-destructive">
                  {t(error.key, error.values)}
                </p>
              )}
            </li>
          );
        })}
      </ol>
      <div className="flex flex-wrap items-center gap-3">
        {lessons.length < TUITION_LIMITS.installmentsMax && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onChange([...lessons, ""])}
          >
            <Plus aria-hidden />
            {t("m02TuitionAddInstallment")}
          </Button>
        )}
        {each && (
          <span className="text-xs text-muted-foreground">
            {t("m02TuitionInstallmentEach", {
              count: lessons.length,
              fee: each,
            })}
          </span>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        {t("m02TuitionInstallmentByLessonNote")}
      </p>
    </div>
  );
}

/** Gói đóng trước: số buổi, giảm %, tên; giá tự tính từ học phí mỗi buổi. */
function Packages({
  packages,
  required,
  perSession,
  errors,
  onChange,
}: {
  packages: PackageDraft[];
  required: boolean;
  perSession: string;
  errors: Record<string, FieldError>;
  onChange: (packages: PackageDraft[]) => void;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const listError = errors.packages;
  const update = (index: number, patch: Partial<PackageDraft>) =>
    onChange(
      packages.map((item, at) => (at === index ? { ...item, ...patch } : item)),
    );
  return (
    <section className="grid gap-2">
      <div className="grid gap-0.5">
        <h3 className="text-sm font-medium">
          {required
            ? t("m02TuitionPackagesRequired")
            : t("m02TuitionPackagesOptional")}
        </h3>
        <p className="text-xs text-muted-foreground">
          {required
            ? t("m02TuitionPackagesRequiredHint")
            : t("m02TuitionPackagesOptionalHint")}
        </p>
      </div>
      {packages.length > 0 && (
        <div className="grid gap-2">
          <div
            aria-hidden
            className="hidden grid-cols-[6rem_6rem_minmax(0,1fr)_8rem_2.75rem] gap-2 text-xs text-muted-foreground sm:grid"
          >
            <span>{t("m02TuitionPackageSessions")}</span>
            <span>{t("m02TuitionPackageDiscount")}</span>
            <span>{t("m02TuitionPackageName")}</span>
            <span className="text-right">{t("m02TuitionPackagePrice")}</span>
            <span />
          </div>
          {packages.map((item, index) => {
            const sessions = Number(item.sessions);
            const discount = Number(item.discountPercent || "0");
            const valid =
              Number.isInteger(sessions) &&
              sessions >= 1 &&
              sessions <= TUITION_LIMITS.packageSessionsMax &&
              discount <= TUITION_LIMITS.discountPercentMax;
            const price =
              valid && perSession
                ? formatFee(
                    packagePrice(perSession, {
                      sessions,
                      discountPercent: discount,
                    }),
                    locale,
                  )
                : "—";
            const rowErrors = [
              errors[`packages.${index}.sessions`],
              errors[`packages.${index}.discountPercent`],
              errors[`packages.${index}.name`],
            ].filter(Boolean) as FieldError[];
            const number = index + 1;
            return (
              <div
                key={index}
                className="grid gap-2 rounded-xl border p-2 sm:border-0 sm:p-0"
              >
                <div className="grid grid-cols-2 items-center gap-2 sm:grid-cols-[6rem_6rem_minmax(0,1fr)_8rem_2.75rem]">
                  <NumberInput
                    aria-label={t("m02TuitionPackageSessionsOf", { number })}
                    aria-invalid={
                      errors[`packages.${index}.sessions`] ? true : undefined
                    }
                    suffix={t("m02TuitionSuffixSessions")}
                    placeholder="10"
                    value={item.sessions}
                    onChange={(value) => update(index, { sessions: value })}
                  />
                  <NumberInput
                    aria-label={t("m02TuitionPackageDiscountOf", { number })}
                    aria-invalid={
                      errors[`packages.${index}.discountPercent`]
                        ? true
                        : undefined
                    }
                    maxLength={2}
                    suffix="%"
                    value={item.discountPercent}
                    onChange={(value) =>
                      update(index, { discountPercent: value })
                    }
                  />
                  <Input
                    className="col-span-2 sm:col-span-1"
                    aria-label={t("m02TuitionPackageNameOf", { number })}
                    aria-invalid={
                      errors[`packages.${index}.name`] ? true : undefined
                    }
                    maxLength={TUITION_LIMITS.packageNameMax + 10}
                    placeholder={
                      sessions > 0
                        ? t("m02TuitionPackageDefaultName", { sessions })
                        : t("m02TuitionPackageName")
                    }
                    value={item.name}
                    onChange={(event) =>
                      update(index, { name: event.target.value })
                    }
                  />
                  <span className="text-sm font-medium tabular-nums sm:text-right">
                    {price}
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-11 justify-self-end"
                    aria-label={t("m02TuitionRemovePackage", { number })}
                    onClick={() =>
                      onChange(packages.filter((_, at) => at !== index))
                    }
                  >
                    <X aria-hidden />
                  </Button>
                </div>
                {rowErrors.map((error, at) => (
                  <p key={at} className="text-xs text-destructive">
                    {t(error.key, error.values)}
                  </p>
                ))}
              </div>
            );
          })}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        {packages.length < TUITION_LIMITS.packagesMax && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onChange([...packages, { ...EMPTY_PACKAGE }])}
          >
            <Plus aria-hidden />
            {t("m02TuitionAddPackage")}
          </Button>
        )}
        <span className="text-xs text-muted-foreground">
          {t("m02TuitionDiscountNote")}
        </span>
      </div>
      {listError && (
        <p className="text-xs text-destructive">
          {t(listError.key, listError.values)}
        </p>
      )}
    </section>
  );
}
