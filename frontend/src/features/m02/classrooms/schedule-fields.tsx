"use client";

import { useId, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  CalendarRange,
  Clock,
  Globe2,
  Infinity as InfinityIcon,
  MapPin,
  Repeat,
  Video,
} from "lucide-react";
import { M02_LIMITS } from "@qllh/domain/client";
import { Input } from "@qllh/ui/components/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@qllh/ui/components/native-select";
import { cn } from "@qllh/ui/lib/utils";
import type { ClassDetail } from "./class-detail/types";
import {
  FormField,
  NumberInput,
  SwitchField,
  UrlInput,
  WeekdayPicker,
} from "./form-fields";
import {
  COMMON_TIMEZONES,
  WEEKDAY_ORDER,
  computedEnd,
  endTimeOf,
  parseDuration,
  plannedSchedule,
  sessionMinutes,
  startOfDay,
  type ClassDraft,
  type FieldError,
} from "./form-logic";

/** Thứ tự chip thứ trong bước Lịch học: Chủ nhật → Thứ bảy (theo mẫu). */
const SUNDAY_FIRST = [0, 1, 2, 3, 4, 5, 6] as const;

export type ScheduleDraft = Pick<
  ClassDraft,
  | "expectedStart"
  | "sessions"
  | "weekdays"
  | "startTime"
  | "duration"
  | "perDayTimes"
  | "dayTimes"
  | "timezone"
  | "mode"
  | "location"
  | "meetingUrl"
>;
type Field = keyof ScheduleDraft;
type Errors = Partial<Record<Field, FieldError>> & {
  dayTimeErrors?: Partial<Record<number, FieldError>>;
};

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

/**
 * Bước Lịch học (Q16): thứ học, giờ bắt đầu (chung hoặc riêng từng thứ),
 * thời lượng, ngày bắt đầu, tổng số buổi (trống = chạy liên tục), hình thức
 * học và link/địa điểm. Ngày kết thúc luôn tự tính, không nhập tay.
 */
export function ScheduleFields({
  value,
  onChange,
  errors,
  show,
  meetSlot,
}: {
  value: ScheduleDraft;
  onChange: (patch: Partial<ScheduleDraft>, field: Field) => void;
  errors: Errors;
  show: (field: Field) => boolean;
  /** Nút/nhãn Google Meet dưới ô link (chỉ khi học trực tuyến). */
  meetSlot?: React.ReactNode;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const [zoneOpen, setZoneOpen] = useState(false);
  const minutes = parseDuration(value.duration);
  const zones = COMMON_TIMEZONES.includes(
    value.timezone as (typeof COMMON_TIMEZONES)[number],
  )
    ? COMMON_TIMEZONES
    : [value.timezone, ...COMMON_TIMEZONES];
  const dayName = new Intl.DateTimeFormat(locale, {
    weekday: "long",
    timeZone: "UTC",
  });
  const perDayDays = WEEKDAY_ORDER.filter((day) =>
    value.weekdays.includes(day),
  );
  const showTimes = show("startTime") || show("duration");

  return (
    <div className="grid gap-5">
      <FormField
        label={t("m02ClassroomsWeekdays")}
        hint={t("m02ClassroomsWeekdaysHint")}
        error={errors.weekdays}
        show={show("weekdays")}
      >
        {(props, labelId) => (
          <WeekdayPicker
            {...props}
            labelledBy={labelId}
            order={SUNDAY_FIRST}
            value={value.weekdays}
            onChange={(weekdays) => onChange({ weekdays }, "weekdays")}
          />
        )}
      </FormField>

      <SwitchField
        checked={value.perDayTimes}
        onChange={(perDayTimes) =>
          onChange(
            {
              perDayTimes,
              // Bật lần đầu: điền sẵn giờ chung cho mọi thứ đã chọn.
              dayTimes: perDayTimes
                ? Object.fromEntries(
                    value.weekdays.map((day) => [
                      day,
                      value.dayTimes[day] || value.startTime,
                    ]),
                  )
                : value.dayTimes,
            },
            "perDayTimes",
          )
        }
        label={t("m02ClassroomsPerDayTimes")}
        hint={t("m02ClassroomsPerDayTimesHint")}
      />

      <div className="grid gap-4 sm:grid-cols-2">
        {value.perDayTimes ? (
          <div className="grid gap-2 sm:col-span-2">
            {perDayDays.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {t("m02ClassroomsPerDayPickDays")}
              </p>
            ) : (
              perDayDays.map((day) => {
                const start = startOfDay(value, day);
                const end = start ? endTimeOf(start, minutes) : null;
                const error = errors.dayTimeErrors?.[day];
                return (
                  <div key={day} className="grid gap-1">
                    <div className="flex flex-wrap items-center gap-3">
                      <label
                        htmlFor={`day-time-${day}`}
                        className="w-24 text-sm font-medium"
                      >
                        {dayName.format(new Date(Date.UTC(2026, 11, 13 + day)))}
                      </label>
                      <Input
                        id={`day-time-${day}`}
                        type="time"
                        step={300}
                        className="w-36"
                        aria-invalid={showTimes && error ? true : undefined}
                        value={value.dayTimes[day] ?? value.startTime}
                        onChange={(event) =>
                          onChange(
                            {
                              dayTimes: {
                                ...value.dayTimes,
                                [day]: event.target.value,
                              },
                              // Giờ chung = giờ của thứ đầu tiên (để lưu và tóm tắt).
                              ...(day === perDayDays[0]
                                ? { startTime: event.target.value }
                                : {}),
                            },
                            "startTime",
                          )
                        }
                      />
                      {end && (
                        <span className="text-sm text-muted-foreground tabular-nums">
                          → {end}
                        </span>
                      )}
                    </div>
                    {showTimes && error && (
                      <p className="pl-[6.75rem] text-xs text-destructive">
                        {t(error.key, error.values)}
                      </p>
                    )}
                  </div>
                );
              })
            )}
          </div>
        ) : (
          <FormField
            label={t("m02ClassroomsStartTime")}
            error={errors.startTime}
            show={showTimes}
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
        )}
        <FormField
          label={t("m02ClassroomsDuration")}
          hint={
            minutes && !value.perDayTimes && endTimeOf(value.startTime, minutes)
              ? t("m02ClassroomsDurationEnds", {
                  end: endTimeOf(value.startTime, minutes)!,
                  minutes,
                })
              : t("m02ClassroomsDurationHint")
          }
          error={errors.duration}
          show={showTimes}
        >
          {(props) => (
            <div className="relative">
              <Input
                {...props}
                inputMode="text"
                autoComplete="off"
                placeholder={t("m02ClassroomsDurationPlaceholder")}
                value={value.duration}
                onChange={(event) =>
                  onChange({ duration: event.target.value }, "duration")
                }
                onBlur={() => {
                  const parsed = parseDuration(value.duration);
                  if (parsed !== null && String(parsed) !== value.duration)
                    onChange({ duration: String(parsed) }, "duration");
                }}
                className="pr-14"
              />
              <span
                aria-hidden
                className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm text-muted-foreground"
              >
                {t("m02ClassroomsMinutesSuffix")}
              </span>
            </div>
          )}
        </FormField>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <FormField
          label={
            <>
              {t("m02ClassroomsStart")}{" "}
              <span aria-hidden className="text-destructive">
                *
              </span>
            </>
          }
          error={errors.expectedStart}
          show={show("expectedStart")}
        >
          {(props) => (
            <Input
              {...props}
              type="date"
              required
              value={value.expectedStart}
              onChange={(event) =>
                onChange({ expectedStart: event.target.value }, "expectedStart")
              }
            />
          )}
        </FormField>
        <FormField
          label={t("m02ClassroomsPlannedSessions")}
          hint={t("m02ClassroomsSessionsOpenHint")}
          error={errors.sessions}
          show={show("sessions")}
        >
          {(props) => (
            <NumberInput
              {...props}
              placeholder={t("m02ClassroomsSessionsPlaceholder")}
              suffix={value.sessions ? t("m02ClassroomsSessionsSuffix") : ""}
              value={value.sessions}
              onChange={(sessions) => onChange({ sessions }, "sessions")}
            />
          )}
        </FormField>
      </div>

      <div className="text-xs text-muted-foreground">
        {zoneOpen ? (
          <FormField
            className="max-w-sm"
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
        ) : (
          <p className="flex flex-wrap items-center gap-1.5">
            <Globe2 aria-hidden className="size-3.5" />
            {t("m02ClassroomsTimezoneCurrent", {
              zone: timezoneLabel(value.timezone, locale),
            })}
            <button
              type="button"
              className="font-medium text-primary underline-offset-2 hover:underline"
              aria-expanded={false}
              onClick={() => setZoneOpen(true)}
            >
              {t("m02ClassroomsTimezoneChange")}
            </button>
          </p>
        )}
      </div>

      <DeliveryFields
        value={value}
        onChange={onChange}
        errors={errors}
        show={show}
        meetSlot={meetSlot}
      />

      <ScheduleBanner value={value} />
    </div>
  );
}

/** Hình thức học + link học trực tuyến / địa điểm. */
function DeliveryFields({
  value,
  onChange,
  errors,
  show,
  meetSlot,
}: {
  value: ScheduleDraft;
  onChange: (patch: Partial<ScheduleDraft>, field: Field) => void;
  errors: Errors;
  show: (field: Field) => boolean;
  meetSlot?: React.ReactNode;
}) {
  const t = useTranslations();
  const labelId = useId();
  return (
    <div className="grid gap-3 rounded-xl border p-4">
      <div
        role="radiogroup"
        aria-labelledby={labelId}
        className="grid gap-2 sm:grid-cols-[auto_1fr] sm:items-center"
      >
        <span id={labelId} className="text-sm font-medium">
          {t("m02ClassroomsMode")}
        </span>
        <div className="grid grid-cols-2 gap-2 sm:max-w-sm">
          {(
            [
              ["ONLINE", Video, t("m02ClassroomsOnline")],
              ["IN_PERSON", MapPin, t("m02ClassroomsInPerson")],
            ] as const
          ).map(([mode, Icon, label]) => (
            <button
              key={mode}
              type="button"
              role="radio"
              aria-checked={value.mode === mode}
              onClick={() => onChange({ mode }, "mode")}
              className={cn(
                "flex min-h-11 items-center justify-center gap-2 rounded-lg border text-sm font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                value.mode === mode
                  ? "border-primary bg-primary/10 text-primary"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              <Icon aria-hidden className="size-4" />
              {label}
            </button>
          ))}
        </div>
      </div>
      {value.mode === "ONLINE" ? (
        <div className="grid gap-2">
          <FormField
            label={t("m02ClassroomsMeetingUrlOnline")}
            hint={t("m02ClassroomsMeetingUrlHint")}
            error={errors.meetingUrl}
            show={show("meetingUrl")}
          >
            {(props) => (
              <UrlInput
                {...props}
                value={value.meetingUrl}
                valid={!errors.meetingUrl}
                onChange={(meetingUrl) =>
                  onChange({ meetingUrl }, "meetingUrl")
                }
              />
            )}
          </FormField>
          {meetSlot}
        </div>
      ) : (
        <FormField
          label={t("m02ClassroomsLocation")}
          hint={t("m02ClassroomsLocationHint")}
          error={errors.location}
          show={show("location")}
          counter={{
            value: value.location.trim().length,
            max: M02_LIMITS.locationMax,
          }}
        >
          {(props) => (
            <Input
              {...props}
              autoComplete="street-address"
              value={value.location}
              onChange={(event) =>
                onChange({ location: event.target.value }, "location")
              }
            />
          )}
        </FormField>
      )}
    </div>
  );
}

/** Dải tóm tắt cuối bước: ngày kết thúc dự kiến hoặc điều còn thiếu. */
function ScheduleBanner({ value }: { value: ScheduleDraft }) {
  const t = useTranslations();
  const locale = useLocale();
  const day = (date: string) =>
    new Intl.DateTimeFormat(locale, {
      weekday: "short",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      timeZone: "UTC",
    }).format(new Date(`${date}T00:00:00Z`));
  let title: string;
  let detail: string | null = null;
  if (!value.weekdays.length) {
    title = t("m02ClassroomsBannerNoDays");
    detail = t("m02ClassroomsBannerNoDaysHint");
  } else if (!value.sessions) {
    title = t("m02ClassroomsBannerOpen");
    detail = t("m02ClassroomsBannerOpenHint", { weeks: 8 });
  } else {
    const plan = plannedSchedule(
      value.expectedStart,
      value.weekdays,
      Number(value.sessions),
    );
    title = plan
      ? t("m02ClassroomsBannerEnds", { date: day(plan.end) })
      : t("m02ClassroomsBannerNeedStart");
    detail = plan
      ? t("m02ClassroomsBannerFirst", {
          date: day(plan.first),
          count: Number(value.sessions),
        })
      : null;
  }
  const lines = scheduleLines(t, locale, scheduleViewFromDraft(value));
  return (
    <section
      aria-live="polite"
      className="grid gap-2 rounded-xl border border-primary/20 bg-primary/5 p-3 text-sm"
    >
      <p className="font-semibold text-primary">{title}</p>
      {detail && <p className="text-muted-foreground">{detail}</p>}
      {lines.length > 0 && (
        <ul className="grid gap-1">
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

/** Lịch dự kiến đã chuẩn hóa để hiển thị (nháp hoặc lớp đã lưu). */
export type ScheduleView = {
  weekdays: number[];
  startTime: string;
  endTime: string;
  /** Giờ bắt đầu riêng theo thứ (nếu có). */
  dayTimes: Partial<Record<number, string>>;
  timezone: string;
  expectedStart: string;
  expectedEnd: string;
  sessions: number | null;
};

export function scheduleViewFromDraft(draft: ScheduleDraft): ScheduleView {
  const minutes = parseDuration(draft.duration);
  const end = draft.startTime ? endTimeOf(draft.startTime, minutes) : null;
  return {
    weekdays: draft.weekdays,
    startTime: end ? draft.startTime : "",
    endTime: end ?? "",
    dayTimes: draft.perDayTimes
      ? Object.fromEntries(
          draft.weekdays.map((day) => [day, startOfDay(draft, day)]),
        )
      : {},
    timezone: draft.timezone,
    expectedStart: draft.expectedStart,
    expectedEnd: computedEnd(draft) ?? "",
    sessions: draft.sessions ? Number(draft.sessions) : null,
  };
}

export function scheduleViewFromDetail(detail: ClassDetail): ScheduleView {
  const dayTimes: Partial<Record<number, string>> = {};
  for (const [day, time] of Object.entries(detail.plannedDayTimes ?? {}))
    dayTimes[Number(day)] = time;
  return {
    weekdays: detail.plannedWeekdays ?? [],
    startTime: detail.plannedStartTime ?? "",
    endTime: detail.plannedEndTime ?? "",
    dayTimes,
    timezone: detail.timezone,
    expectedStart: detail.expectedStart?.slice(0, 10) ?? "",
    expectedEnd: detail.expectedEnd?.slice(0, 10) ?? "",
    sessions: detail.plannedSessions ?? null,
  };
}

/** Tóm tắt lịch dự kiến bằng lời: thứ học, giờ học, số buổi, khoảng ngày. */
export function ScheduleSummary({
  value,
  bare = false,
}: {
  value: ScheduleView;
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
  value: ScheduleView,
) {
  const lines: { icon: typeof Clock; text: string }[] = [];
  if (value.weekdays.length)
    lines.push({ icon: Repeat, text: weekdayNames(locale, value.weekdays) });
  const minutes = sessionMinutes(value.startTime, value.endTime);
  const perDay = WEEKDAY_ORDER.filter(
    (day) => value.weekdays.includes(day) && value.dayTimes[day],
  );
  const distinct = new Set(perDay.map((day) => value.dayTimes[day]));
  if (minutes && distinct.size > 1) {
    const short = new Intl.DateTimeFormat(locale, {
      weekday: "short",
      timeZone: "UTC",
    });
    lines.push({
      icon: Clock,
      text: `${perDay
        .map(
          (day) =>
            `${short.format(new Date(Date.UTC(2026, 11, 13 + day)))} ${value.dayTimes[day]}`,
        )
        .join(", ")} (${t("m02ClassroomsMinutes", { count: minutes })})`,
    });
  } else if (minutes)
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
  if (value.sessions) {
    const range = [value.expectedStart, value.expectedEnd]
      .filter(Boolean)
      .map((date) => day(date))
      .join(" → ");
    lines.push({
      icon: CalendarRange,
      text: [t("m02ClassroomsSessionsCount", { count: value.sessions }), range]
        .filter(Boolean)
        .join(" · "),
    });
  } else if (value.expectedStart)
    lines.push({
      icon: InfinityIcon,
      text: t("m02ClassroomsOpenFrom", { date: day(value.expectedStart) }),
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
