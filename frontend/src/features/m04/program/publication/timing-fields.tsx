"use client";
import { useId, useState } from "react";
import { useTranslations } from "next-intl";
import {
  PROGRAM_PUBLICATION_LIMITS as L,
  programOffsetPresets,
  type ProgramPolicyMode,
  type ProgramReleaseMode,
} from "@qllh/domain/client";
import { Input } from "@qllh/ui/components/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@qllh/ui/components/native-select";
import { cn } from "@qllh/ui/lib/utils";
import { useProgramTime } from "./use-program-time";

export type DstChoice = "SHIFT_FORWARD" | "EARLIER" | "LATER";
export type TimingMode = "NOW" | ProgramReleaseMode;
export type Timing = {
  mode: TimingMode;
  /** null = đang nhập chưa hợp lệ. */
  offset: number | null;
  date: string;
  time: string;
  dst: DstChoice | null;
};

/** Phần `release` gửi máy chủ; null khi còn thiếu hoặc sai. */
export function releaseOf(timing: Timing) {
  switch (timing.mode) {
    case "NOW":
      return null;
    case "BEFORE_START":
      return timing.offset === null
        ? null
        : { mode: timing.mode, offsetMinutes: timing.offset };
    case "FIXED_TIME":
      return timing.date && timing.time
        ? {
            mode: timing.mode,
            localDate: timing.date,
            localTime: timing.time,
            ...(timing.dst ? { dstChoice: timing.dst } : {}),
          }
        : null;
    default:
      return { mode: timing.mode };
  }
}

/** Nhóm nút chọn một, mỗi dòng đủ 44px; phần nhập thêm nằm ngay dưới dòng chọn. */
export function ModeRadios<Mode extends TimingMode | ProgramPolicyMode>({
  legend,
  modes,
  value,
  onChange,
  extra,
  disabled,
}: {
  legend: string;
  modes: readonly Mode[];
  value: Mode;
  onChange: (mode: Mode) => void;
  extra?: (mode: Mode) => React.ReactNode;
  disabled?: boolean;
}) {
  const t = useTranslations();
  const name = useId();
  return (
    <fieldset disabled={disabled}>
      <legend className="mb-2 text-sm font-medium">{legend}</legend>
      <div className="divide-y overflow-hidden rounded-lg border">
        {modes.map((mode) => {
          const checked = mode === value;
          const detail = checked ? extra?.(mode) : null;
          return (
            <div
              key={mode}
              className={cn("transition-colors", checked && "bg-primary/5")}
            >
              <label className="flex min-h-11 cursor-pointer items-center gap-3 px-3 py-2 text-sm has-focus-visible:ring-3 has-focus-visible:ring-ring/50 has-focus-visible:ring-inset">
                <input
                  type="radio"
                  name={name}
                  checked={checked}
                  onChange={() => onChange(mode)}
                  className="size-4 shrink-0 accent-primary outline-none"
                />
                <span className={cn(checked && "font-medium")}>
                  {t(`m04PubMode_${mode as TimingMode | ProgramPolicyMode}`)}
                </span>
              </label>
              {detail ? <div className="px-3 pb-3 pl-10">{detail}</div> : null}
            </div>
          );
        })}
      </div>
    </fieldset>
  );
}

const UNITS = { minutes: 1, hours: 60, days: 1440 } as const;
type Unit = keyof typeof UNITS;
const unitKey = {
  minutes: "m04PubUnitMinutes",
  hours: "m04PubUnitHours",
  days: "m04PubUnitDays",
} as const;

/** Mở trước bao lâu: mốc gợi ý, hoặc tự nhập từ 1 phút đến 7 ngày. */
export function OffsetField({
  value,
  onChange,
}: {
  value: number | null;
  onChange: (minutes: number | null) => void;
}) {
  const t = useTranslations();
  const id = useId();
  const time = useProgramTime("UTC");
  const preset = (programOffsetPresets as readonly number[]).includes(
    value ?? -1,
  );
  const [custom, setCustom] = useState(!preset);
  const [unit, setUnit] = useState<Unit>(
    value && value % 1440 === 0
      ? "days"
      : value && value % 60 === 0
        ? "hours"
        : "minutes",
  );
  const [text, setText] = useState(value ? String(value / UNITS[unit]) : "");
  const apply = (nextText: string, nextUnit: Unit) => {
    setText(nextText);
    setUnit(nextUnit);
    const minutes = Number(nextText) * UNITS[nextUnit];
    onChange(
      nextText.trim() &&
        Number.isInteger(minutes) &&
        minutes >= L.offsetMinutesMin &&
        minutes <= L.offsetMinutesMax
        ? minutes
        : null,
    );
  };
  return (
    <div className="grid gap-2">
      <NativeSelect
        aria-label={t("m04PubOffset")}
        className="w-full sm:w-56"
        value={custom ? "custom" : String(value)}
        onChange={(event) => {
          const next = event.target.value;
          setCustom(next === "custom");
          if (next !== "custom") onChange(Number(next));
          else if (value) apply(String(value / UNITS[unit]), unit);
        }}
      >
        {programOffsetPresets.map((minutes) => (
          <NativeSelectOption key={minutes} value={minutes}>
            {time.offset(minutes)}
          </NativeSelectOption>
        ))}
        <NativeSelectOption value="custom">
          {t("m04PubOffsetCustom")}
        </NativeSelectOption>
      </NativeSelect>
      {custom ? (
        <>
          <div className="flex gap-2">
            <Input
              inputMode="numeric"
              aria-label={t("m04PubOffsetValue")}
              aria-invalid={value === null}
              aria-describedby={value === null ? `${id}-error` : undefined}
              value={text}
              className="min-h-11 w-24"
              onChange={(event) => apply(event.target.value, unit)}
            />
            <NativeSelect
              aria-label={t("m04PubOffsetUnit")}
              value={unit}
              className="[&_select]:min-h-11"
              onChange={(event) => apply(text, event.target.value as Unit)}
            >
              {(Object.keys(UNITS) as Unit[]).map((key) => (
                <NativeSelectOption key={key} value={key}>
                  {t(unitKey[key])}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
          {value === null ? (
            <p id={`${id}-error`} className="text-xs text-destructive">
              {t("m04PubOffsetInvalid")}
            </p>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

/** Ngày giờ theo múi giờ của LỚP; giờ rơi vào lúc đổi mùa hè phải chọn cách hiểu. */
export function FixedTimeField({
  timing,
  timezone,
  dstKind,
  onChange,
}: {
  timing: Timing;
  timezone: string;
  dstKind: "GAP" | "OVERLAP" | null;
  onChange: (patch: Partial<Timing>) => void;
}) {
  const t = useTranslations();
  const choices: readonly DstChoice[] =
    dstKind === "GAP" ? ["SHIFT_FORWARD"] : ["EARLIER", "LATER"];
  return (
    <div className="grid gap-2">
      <div className="grid grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-2 sm:max-w-sm">
        <Input
          type="date"
          aria-label={t("m04PubDate")}
          className="min-h-11"
          value={timing.date}
          onChange={(event) =>
            onChange({ date: event.target.value, dst: null })
          }
        />
        <Input
          type="time"
          aria-label={t("m04PubTime")}
          className="min-h-11"
          value={timing.time}
          onChange={(event) =>
            onChange({ time: event.target.value, dst: null })
          }
        />
      </div>
      <p className="text-xs text-muted-foreground">
        {t("m04PubFixedHint", { timezone })}
      </p>
      {dstKind || timing.dst ? (
        <fieldset className="grid gap-1 rounded-lg bg-amber-500/10 p-2 text-sm text-amber-900 dark:text-amber-200">
          <legend className="sr-only">{t("m04PubDstTitle")}</legend>
          <p aria-hidden className="px-1">
            {t("m04PubDstTitle")}
          </p>
          {(dstKind ? choices : [timing.dst!]).map((choice) => (
            <label
              key={choice}
              className="flex min-h-11 items-center gap-3 px-1"
            >
              <input
                type="radio"
                checked={timing.dst === choice}
                onChange={() => onChange({ dst: choice })}
                className="size-4 accent-primary"
              />
              {t(`m04PubDst_${choice}`)}
            </label>
          ))}
        </fieldset>
      ) : null}
    </div>
  );
}
