"use client";

import { useLocale, useTranslations } from "next-intl";
import { CalendarRange, Clock, Globe2, Repeat } from "lucide-react";
import { Input } from "@qllh/ui/components/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@qllh/ui/components/native-select";
import { cn } from "@qllh/ui/lib/utils";
import { FormField, WeekdayPicker } from "./form-fields";
import {
  COMMON_TIMEZONES,
  WEEKDAY_ORDER,
  plannedSchedule,
  sessionMinutes,
  type ClassDraft,
  type FieldError,
} from "./form-logic";

export type ScheduleDraft = Pick<
  ClassDraft,
  | "expectedStart"
  | "expectedEnd"
  | "sessions"
  | "weekdays"
  | "startTime"
  | "endTime"
  | "timezone"
  | "autoEnd"
>;
type Field = keyof ScheduleDraft;

/** Ngày kết thúc tự tính từ số buổi + thứ học + ngày bắt đầu (null nếu chưa đủ dữ liệu). */
export function computedEnd(draft: ScheduleDraft) {
  if (!draft.sessions) return null;
  return (
    plannedSchedule(draft.expectedStart, draft.weekdays, Number(draft.sessions))
      ?.end ?? null
  );
}

/** Đang ở chế độ tự tính và đủ dữ liệu thì ngày kết thúc lấy theo lịch; số buổi luôn được giữ. */
export function withPlannedEnd<T extends ScheduleDraft>(draft: T): T {
  const end = draft.autoEnd ? computedEnd(draft) : null;
  return end ? { ...draft, expectedEnd: end } : draft;
}

function timezoneLabel(zone: string, locale: string) {
  try {
    const offset = new Intl.DateTimeFormat(locale, {
      timeZone: zone,
      timeZoneName: "shortOffset",
    })
      .formatToParts(new Date())
      .find((part) => part.type === "timeZoneName")?.value;
    return `${zone.replace(/_/g, " ")}${offset ? ` (${offset})` : ""}`;
  } catch {
    return zone;
  }
}

export function ScheduleFields({
  value,
  onChange,
  errors,
  show,
}: {
  value: ScheduleDraft;
  onChange: (patch: Partial<ScheduleDraft>, field: Field) => void;
  errors: Partial<Record<Field, FieldError>>;
  show: (field: Field) => boolean;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const calculated = computedEnd(value);
  const auto = value.autoEnd && Boolean(calculated);
  const effectiveEnd = withPlannedEnd(value).expectedEnd;
  const canRecalc =
    !value.autoEnd && Boolean(calculated) && calculated !== value.expectedEnd;
  const zones = COMMON_TIMEZONES.includes(
    value.timezone as (typeof COMMON_TIMEZONES)[number],
  )
    ? COMMON_TIMEZONES
    : [value.timezone, ...COMMON_TIMEZONES];
  return (
    <div className="grid gap-4">
      <FormField
        label={t("m02ClassroomsWeekdays")}
        error={errors.weekdays}
        show={show("weekdays") || show("sessions")}
      >
        {(props, labelId) => (
          <WeekdayPicker
            {...props}
            labelledBy={labelId}
            value={value.weekdays}
            onChange={(weekdays) => onChange({ weekdays }, "weekdays")}
          />
        )}
      </FormField>
      <div className="grid gap-4 sm:grid-cols-3">
        <FormField
          label={t("m02ClassroomsStartTime")}
          error={errors.startTime}
          show={show("startTime") || show("endTime")}
        >
          {(props) => (
            <Input
              {...props}
              type="time"
              step={300}
              value={value.startTime}
              onChange={(event) =>
                onChange({ startTime: event.target.value }, "startTime")
              }
            />
          )}
        </FormField>
        <FormField
          label={t("m02ClassroomsEndTime")}
          error={errors.endTime}
          show={show("endTime")}
        >
          {(props) => (
            <Input
              {...props}
              type="time"
              step={300}
              min={value.startTime || undefined}
              value={value.endTime}
              onChange={(event) =>
                onChange({ endTime: event.target.value }, "endTime")
              }
            />
          )}
        </FormField>
        <FormField
          label={t("m02ClassroomsTimezoneLabel")}
          hint={t("m02ClassroomsTimezoneHint")}
        >
          {(props) => (
            <NativeSelect
              {...props}
              className="w-full"
              value={value.timezone}
              onChange={(event) =>
                onChange({ timezone: event.target.value }, "timezone")
              }
            >
              {zones.map((zone) => (
                <NativeSelectOption key={zone} value={zone}>
                  {timezoneLabel(zone, locale)}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          )}
        </FormField>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <FormField
          label={t("m02ClassroomsStart")}
          error={errors.expectedStart}
          show={show("expectedStart") || show("sessions")}
        >
          {(props) => (
            <Input
              {...props}
              type="date"
              value={value.expectedStart}
              onChange={(event) =>
                onChange({ expectedStart: event.target.value }, "expectedStart")
              }
            />
          )}
        </FormField>
        <FormField
          label={t("m02ClassroomsPlannedSessions")}
          hint={
            value.sessions && !calculated
              ? t("m02ClassroomsAutoEndNeeds")
              : t("m02ClassroomsSessionsHint")
          }
          error={errors.sessions}
          show={show("sessions")}
        >
          {(props) => (
            <Input
              {...props}
              type="number"
              inputMode="numeric"
              min={1}
              max={500}
              placeholder="24"
              value={value.sessions}
              onChange={(event) =>
                onChange(
                  { sessions: event.target.value.replace(/\D/g, "") },
                  "sessions",
                )
              }
            />
          )}
        </FormField>
        <FormField
          label={
            <span className="flex items-center gap-2">
              {t("m02ClassroomsEnd")}
              {canRecalc && (
                <button
                  type="button"
                  onClick={() => onChange({ autoEnd: true }, "expectedEnd")}
                  className="text-xs font-normal text-primary underline-offset-2 hover:underline"
                >
                  {t("m02ClassroomsRecalcEnd")}
                </button>
              )}
            </span>
          }
          hint={
            auto
              ? t("m02ClassroomsEndAuto")
              : canRecalc
                ? t("m02ClassroomsEndManual")
                : undefined
          }
          error={errors.expectedEnd}
          show={show("expectedEnd") || show("expectedStart")}
        >
          {(props) => (
            <Input
              {...props}
              type="date"
              min={value.expectedStart || undefined}
              value={effectiveEnd}
              onChange={(event) =>
                onChange(
                  { expectedEnd: event.target.value, autoEnd: false },
                  "expectedEnd",
                )
              }
              className={cn(auto && "border-primary/50 bg-primary/5")}
            />
          )}
        </FormField>
      </div>
      <ScheduleSummary value={value} />
    </div>
  );
}

/** Tóm tắt lịch dự kiến bằng lời: thứ học, giờ học, số buổi, khoảng ngày. */
export function ScheduleSummary({
  value,
  bare = false,
}: {
  value: ScheduleDraft;
  /** Không khung, không tiêu đề — dùng bên trong thẻ đã có tiêu đề riêng. */
  bare?: boolean;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const lines = scheduleLines(t, locale, value);
  return (
    <section
      aria-live="polite"
      aria-label={t("m02ClassroomsScheduleSummaryTitle")}
      className={cn(
        "text-sm",
        !bare && "rounded-xl border border-primary/20 bg-primary/5 p-3",
      )}
    >
      {!bare && (
        <h3 className="mb-2 text-xs font-semibold tracking-wide text-primary uppercase">
          {t("m02ClassroomsScheduleSummaryTitle")}
        </h3>
      )}
      {lines.length === 0 ? (
        <p className="text-muted-foreground">{t("m02ClassroomsNoSchedule")}</p>
      ) : (
        <ul className="grid gap-1.5">
          {lines.map(({ icon: Icon, text }) => (
            <li key={text} className="flex items-start gap-2">
              <Icon
                aria-hidden
                className="mt-0.5 size-4 shrink-0 text-primary"
              />
              <span>{text}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

type Translate = ReturnType<typeof useTranslations>;

export function weekdayNames(
  locale: string,
  days: readonly number[],
  style: "long" | "short" = "long",
) {
  const name = new Intl.DateTimeFormat(locale, {
    weekday: style,
    timeZone: "UTC",
  });
  const ordered = WEEKDAY_ORDER.filter((day) => days.includes(day)).map((day) =>
    name.format(new Date(Date.UTC(2026, 11, 13 + day))),
  );
  return new Intl.ListFormat(locale, {
    style: style === "short" ? "narrow" : "long",
    type: "conjunction",
  }).format(ordered);
}

export function scheduleLines(
  t: Translate,
  locale: string,
  value: ScheduleDraft,
) {
  const lines: { icon: typeof Clock; text: string }[] = [];
  const effective = withPlannedEnd(value);
  if (value.weekdays.length)
    lines.push({ icon: Repeat, text: weekdayNames(locale, value.weekdays) });
  const minutes = sessionMinutes(value.startTime, value.endTime);
  if (minutes)
    lines.push({
      icon: Clock,
      text: `${value.startTime} – ${value.endTime} (${t("m02ClassroomsMinutes", { count: minutes })})`,
    });
  if (minutes || value.weekdays.length)
    lines.push({ icon: Globe2, text: timezoneLabel(value.timezone, locale) });
  const day = (date: string) =>
    new Intl.DateTimeFormat(locale, {
      weekday: "short",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      timeZone: "UTC",
    }).format(new Date(`${date}T00:00:00Z`));
  const range = [effective.expectedStart, effective.expectedEnd]
    .filter(Boolean)
    .map((date) => day(date))
    .join(" → ");
  const sessions = value.sessions
    ? t("m02ClassroomsSessionsCount", { count: Number(value.sessions) })
    : "";
  if (range || sessions)
    lines.push({
      icon: CalendarRange,
      text: [sessions, range].filter(Boolean).join(" · "),
    });
  return lines;
}

/** Lịch gọn cho thẻ/bảng lớp, ví dụ "Th 2, Th 4, Th 6 · 18:30–20:00" (null nếu chưa có). */
export function compactSchedule(
  locale: string,
  row: {
    plannedWeekdays?: number[] | null;
    plannedStartTime?: string | null;
    plannedEndTime?: string | null;
  },
) {
  const days = row.plannedWeekdays?.length
    ? weekdayNames(locale, row.plannedWeekdays, "short")
    : "";
  const time =
    row.plannedStartTime && row.plannedEndTime
      ? `${row.plannedStartTime}–${row.plannedEndTime}`
      : "";
  return [days, time].filter(Boolean).join(" · ") || null;
}
