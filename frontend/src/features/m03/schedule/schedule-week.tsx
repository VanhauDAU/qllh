"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import {
  Ban,
  CalendarDays,
  CalendarOff,
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  History,
  MapPin,
  Moon,
  Sun,
  Sunrise,
  Video,
} from "lucide-react";
import { Button } from "@qllh/ui/components/button";
import { cn } from "@qllh/ui/lib/utils";
import { localDateKey } from "./schedule-parts";

const DAY = 86_400_000;

/** Đầu tuần (thứ Hai, 00:00 giờ máy) chứa `date`. */
export function mondayOf(date: Date) {
  const start = new Date(date);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  return start;
}

function addDays(date: Date, days: number) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

function startOfDay(date: Date) {
  const day = new Date(date);
  day.setHours(0, 0, 0, 0);
  return day;
}

export type CalendarView = "week" | "month";

export type CalendarDay = {
  date: Date;
  /** Ngày địa phương "YYYY-MM-DD" theo giờ máy người xem. */
  key: string;
  /** Thuộc tháng đang xem (kiểu Tuần: luôn đúng). */
  inPeriod: boolean;
};

/**
 * Trạng thái lịch đang xem: kiểu Tuần/Tháng, mốc ngày, ngày được chọn
 * (điện thoại và kiểu Tháng hiện chi tiết ngày đó bên dưới lưới).
 */
export function useCalendar() {
  const [anchor, setAnchor] = useState(() => startOfDay(new Date()));
  const [view, setViewState] = useState<CalendarView>("week");
  const [selected, setSelected] = useState<string | null>(null);
  // Ngày "hôm nay" và nhãn khoảng phụ thuộc giờ máy người xem: chỉ dựng sau
  // khi chạy trên trình duyệt để tránh lệch hydration khi server khác múi giờ.
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const viewerTz = Intl.DateTimeFormat().resolvedOptions().timeZone;

  const { range, days } = useMemo(() => {
    const month = anchor.getMonth();
    const from =
      view === "week"
        ? mondayOf(anchor)
        : mondayOf(new Date(anchor.getFullYear(), month, 1));
    const to =
      view === "week"
        ? addDays(from, 7)
        : addDays(mondayOf(new Date(anchor.getFullYear(), month + 1, 0)), 7);
    const count = Math.round((to.getTime() - from.getTime()) / DAY);
    return {
      range: { from, to },
      days: Array.from({ length: count }, (_, index): CalendarDay => {
        const date = addDays(from, index);
        return {
          date,
          key: localDateKey(date, viewerTz),
          inPeriod: view === "week" || date.getMonth() === month,
        };
      }),
    };
  }, [anchor, view, viewerTz]);

  const now = new Date();
  const offset =
    view === "week"
      ? Math.round(
          (mondayOf(anchor).getTime() - mondayOf(now).getTime()) / (7 * DAY),
        )
      : anchor.getFullYear() * 12 +
        anchor.getMonth() -
        (now.getFullYear() * 12 + now.getMonth());

  return {
    ready,
    view,
    anchor,
    range,
    days,
    offset,
    today: localDateKey(now, viewerTz),
    selected,
    select: setSelected,
    /** Đổi kiểu xem, giữ ngày đang chọn trong khoảng mới. */
    setView: (next: CalendarView) => {
      const day = days.find((item) => item.key === selected);
      if (day) setAnchor(startOfDay(day.date));
      setViewState(next);
    },
    /** Lùi/tiến `steps` tuần hoặc tháng tùy kiểu xem. */
    shift: (steps: number) => {
      setSelected(null);
      setAnchor((current) =>
        view === "week"
          ? addDays(current, steps * 7)
          : new Date(current.getFullYear(), current.getMonth() + steps, 1),
      );
    },
    goTo: (date: Date) => {
      setAnchor(startOfDay(date));
      setSelected(localDateKey(date, viewerTz));
    },
  };
}
export type CalendarState = ReturnType<typeof useCalendar>;

/**
 * Thanh điều hướng: [‹ | khoảng ngày/tháng (bấm để chọn ngày) | ›], nhãn
 * tương đối (Tuần này/Tháng sau…), nút Hôm nay khi đang ở khoảng khác,
 * chuyển kiểu xem Tuần/Tháng.
 */
export function CalendarToolbar({
  calendar,
  children,
}: {
  calendar: CalendarState;
  /** Bộ lọc đặt bên phải. */
  children?: React.ReactNode;
}) {
  const t = useTranslations();
  const format = useFormatter();
  const dateRef = useRef<HTMLInputElement>(null);
  const { view, offset } = calendar;
  const label =
    view === "week"
      ? format.dateTimeRange(calendar.days[0]!.date, calendar.days[6]!.date, {
          day: "numeric",
          month: "short",
          year: "numeric",
        })
      : format.dateTime(calendar.anchor, { month: "long", year: "numeric" });
  const relative =
    view === "week"
      ? offset === 0
        ? t("m03ScheduleThisWeek")
        : offset === 1
          ? t("m03ScheduleNextWeekLabel")
          : offset === -1
            ? t("m03ScheduleLastWeek")
            : offset > 0
              ? t("m03ScheduleWeeksAhead", { count: offset })
              : t("m03ScheduleWeeksAgo", { count: -offset })
      : offset === 0
        ? t("m03ScheduleThisMonth")
        : offset === 1
          ? t("m03ScheduleNextMonthLabel")
          : offset === -1
            ? t("m03ScheduleLastMonthLabel")
            : offset > 0
              ? t("m03ScheduleMonthsAhead", { count: offset })
              : t("m03ScheduleMonthsAgo", { count: -offset });
  const navButton =
    "grid w-10 shrink-0 place-items-center text-muted-foreground transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:bg-muted";
  return (
    <div className="flex flex-col gap-3 border-b p-3 sm:p-4 2xl:flex-row 2xl:items-end">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex min-w-0 flex-1 basis-full items-stretch overflow-hidden rounded-xl border bg-background shadow-xs sm:inline-flex sm:flex-none sm:basis-auto">
          <button
            type="button"
            aria-label={t(
              view === "week" ? "m03SchedulePrevWeek" : "m03SchedulePrevMonth",
            )}
            onClick={() => calendar.shift(-1)}
            className={navButton}
          >
            <ChevronLeft aria-hidden className="size-4" />
          </button>
          <label className="relative flex min-w-0 flex-1 cursor-pointer flex-col items-center justify-center border-x px-4 py-1.5 text-center transition-colors hover:bg-muted sm:min-w-52">
            <span className="text-sm font-semibold tabular-nums first-letter:uppercase">
              {calendar.ready ? label : " "}
            </span>
            <span
              className={cn(
                "text-xs",
                offset === 0
                  ? "font-medium text-primary"
                  : "text-muted-foreground",
              )}
            >
              {calendar.ready ? relative : " "}
            </span>
            <input
              ref={dateRef}
              type="date"
              aria-label={t("m03ScheduleJumpTo")}
              className="absolute inset-0 cursor-pointer opacity-0"
              value=""
              onClick={(event) => event.currentTarget.showPicker?.()}
              onChange={(event) => {
                if (event.target.value)
                  calendar.goTo(new Date(`${event.target.value}T12:00:00`));
              }}
            />
          </label>
          <button
            type="button"
            aria-label={t(
              view === "week" ? "m03ScheduleNextWeek" : "m03ScheduleNextMonth",
            )}
            onClick={() => calendar.shift(1)}
            className={navButton}
          >
            <ChevronRight aria-hidden className="size-4" />
          </button>
        </div>
        <div
          role="radiogroup"
          aria-label={t("m03ScheduleView")}
          className="inline-flex rounded-xl border bg-muted/50 p-0.5"
        >
          {(
            [
              ["week", CalendarRange, "m03ScheduleViewWeek"],
              ["month", CalendarDays, "m03ScheduleViewMonth"],
            ] as const
          ).map(([value, Icon, key]) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={view === value}
              onClick={() => calendar.setView(value)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-sm transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                view === value
                  ? "bg-background font-medium shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Icon aria-hidden className="size-4" />
              {t(key)}
            </button>
          ))}
        </div>
        {offset !== 0 ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => calendar.goTo(new Date())}
          >
            {t("m03ScheduleToday")}
          </Button>
        ) : null}
      </div>
      {children ? (
        // Điện thoại: bộ lọc xếp lưới 2 cột thay vì mỗi ô một dòng.
        <div className="grid grid-cols-2 items-end gap-2 sm:flex sm:flex-wrap 2xl:ml-auto">
          {children}
        </div>
      ) : null}
    </div>
  );
}

/** Một buổi trên lịch (đã chuẩn hóa từ dữ liệu giáo viên/học viên). */
export type CalendarItem = {
  id: string;
  dateKey: string;
  startsAt: string;
  endsAt: string;
  timeLabel: string;
  title: string;
  subtitle: string;
  mode: "ONLINE" | "IN_PERSON";
  place: string;
  cancelled: boolean;
  /** Buổi học bù (kind MAKEUP). */
  makeup: boolean;
  draft: boolean;
  badge?: React.ReactNode;
  href?: string;
  /** Bấm thẻ để mở chi tiết tại chỗ (ưu tiên hơn `href`). */
  onSelect?: () => void;
  action?: React.ReactNode;
};

/**
 * Loại thẻ quyết định màu: đã hủy > học bù > trực tuyến/trực tiếp. Màu luôn
 * đi kèm biểu tượng/nhãn nên không chỉ dựa vào màu để phân biệt.
 */
export type LessonCategory = "online" | "inPerson" | "makeup" | "cancelled";
export function lessonCategory(lesson: {
  cancelled: boolean;
  makeup: boolean;
  mode: "ONLINE" | "IN_PERSON";
}): LessonCategory {
  if (lesson.cancelled) return "cancelled";
  if (lesson.makeup) return "makeup";
  return lesson.mode === "ONLINE" ? "online" : "inPerson";
}

export const CATEGORY_STYLE = {
  online: {
    card: "border-l-sky-500 bg-sky-50 dark:border-l-sky-400 dark:bg-sky-400/10",
    chip: "bg-sky-100 text-sky-950 hover:bg-sky-200 dark:bg-sky-400/15 dark:text-sky-100 dark:hover:bg-sky-400/25",
    dot: "bg-sky-500 dark:bg-sky-400",
    icon: Video,
    label: "m03ScheduleLegendOnline",
  },
  inPerson: {
    card: "border-l-emerald-500 bg-emerald-50 dark:border-l-emerald-400 dark:bg-emerald-400/10",
    chip: "bg-emerald-100 text-emerald-950 hover:bg-emerald-200 dark:bg-emerald-400/15 dark:text-emerald-100 dark:hover:bg-emerald-400/25",
    dot: "bg-emerald-500 dark:bg-emerald-400",
    icon: MapPin,
    label: "m03ScheduleLegendInPerson",
  },
  makeup: {
    card: "border-l-violet-500 bg-violet-50 dark:border-l-violet-400 dark:bg-violet-400/10",
    chip: "bg-violet-100 text-violet-950 hover:bg-violet-200 dark:bg-violet-400/15 dark:text-violet-100 dark:hover:bg-violet-400/25",
    dot: "bg-violet-500 dark:bg-violet-400",
    icon: History,
    label: "m03ScheduleLegendMakeup",
  },
  cancelled: {
    card: "border-l-red-500 bg-red-50 dark:border-l-red-400 dark:bg-red-400/10",
    chip: "bg-red-100 text-red-950/80 line-through decoration-red-900/40 hover:bg-red-200 dark:bg-red-400/15 dark:text-red-100/80 dark:decoration-red-100/40 dark:hover:bg-red-400/25",
    dot: "bg-red-500 dark:bg-red-400",
    icon: Ban,
    label: "m03ScheduleLegendCancelled",
  },
} as const satisfies Record<
  LessonCategory,
  {
    card: string;
    chip: string;
    dot: string;
    icon: typeof Video;
    label: string;
  }
>;
const CATEGORIES = Object.keys(CATEGORY_STYLE) as LessonCategory[];

/** Buổi trong ngày theo giờ bắt đầu (giờ lớp): sáng < 12h, chiều < 18h, tối. */
const PERIODS = [
  {
    id: "morning",
    icon: Sunrise,
    label: "m03SchedulePeriodMorning",
    range: "00:00–12:00",
  },
  {
    id: "afternoon",
    icon: Sun,
    label: "m03SchedulePeriodAfternoon",
    range: "12:00–18:00",
  },
  {
    id: "evening",
    icon: Moon,
    label: "m03SchedulePeriodEvening",
    range: "18:00–24:00",
  },
] as const;
type PeriodId = (typeof PERIODS)[number]["id"];
function periodOf(item: CalendarItem): PeriodId {
  const hour = Number.parseInt(item.timeLabel.slice(0, 2), 10);
  return hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening";
}
function startLabel(item: CalendarItem) {
  return item.timeLabel.split("–")[0] ?? item.timeLabel;
}

function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/** Ngày nghỉ hiển thị trên lịch: ngày địa phương "YYYY-MM-DD" và tên. */
export type CalendarHoliday = { date: string; name: string };

/**
 * Lịch Tuần/Tháng dùng chung cho cổng giáo viên và học viên.
 * - Tuần: màn rộng là lưới 7 cột × Sáng/Chiều/Tối; điện thoại là dải 7 ngày
 *   kèm chấm màu, bấm ngày để xem các buổi của ngày đó.
 * - Tháng: lưới tháng (màn rộng có thẻ giờ + tên lớp, điện thoại có chấm màu),
 *   chi tiết ngày đang chọn hiện bên dưới.
 * Màu thẻ theo loại buổi (trực tuyến/trực tiếp/học bù/đã hủy), có chú thích
 * cuối lịch. Ngày nghỉ được tô và ghi tên — chỉ hiển thị (Q08).
 */
export function ScheduleCalendar({
  calendar,
  items,
  empty,
  holidays = [],
}: {
  calendar: CalendarState;
  items: CalendarItem[];
  empty: React.ReactNode;
  holidays?: readonly CalendarHoliday[];
}) {
  const t = useTranslations();
  const locale = useLocale();
  const now = useNow();
  const byDay = useMemo(() => {
    const map = new Map<string, CalendarItem[]>();
    const sorted = [...items].sort(
      (a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt),
    );
    for (const item of sorted)
      map.set(item.dateKey, [...(map.get(item.dateKey) ?? []), item]);
    return map;
  }, [items]);
  const holidayOf = useMemo(() => {
    const map = new Map<string, string>();
    for (const row of holidays) {
      const current = map.get(row.date);
      map.set(row.date, current ? `${current} · ${row.name}` : row.name);
    }
    return map;
  }, [holidays]);
  const format = useMemo(
    () => ({
      weekday: new Intl.DateTimeFormat(locale, { weekday: "short" }),
      dayNum: new Intl.DateTimeFormat(locale, { day: "numeric" }),
      longDay: new Intl.DateTimeFormat(locale, {
        weekday: "long",
        day: "numeric",
        month: "long",
      }),
    }),
    [locale],
  );

  const { days, view, today } = calendar;
  const periodDays = days.filter((day) => day.inPeriod);
  // Ngày đang xem chi tiết: ngày đã chọn → hôm nay → ngày đầu có buổi → ngày đầu.
  const selectedKey =
    (calendar.selected &&
      days.some((day) => day.key === calendar.selected) &&
      calendar.selected) ||
    periodDays.find((day) => day.key === today)?.key ||
    periodDays.find((day) => byDay.has(day.key))?.key ||
    periodDays[0]!.key;
  const selectedDay = days.find((day) => day.key === selectedKey)!;
  const periodHolidays = periodDays.flatMap((day) => {
    const name = holidayOf.get(day.key);
    return name ? [{ day, name }] : [];
  });

  const strip = periodHolidays.length ? (
    <ul className="flex flex-wrap gap-2 border-b bg-rose-50/60 px-4 py-2 text-sm dark:bg-rose-400/5">
      {periodHolidays.map(({ day, name }) => (
        <li
          key={day.key}
          className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-background px-2.5 py-0.5 text-rose-700 dark:border-rose-400/30 dark:text-rose-300"
        >
          <CalendarOff aria-hidden className="size-3.5" />
          <span className="font-medium first-letter:uppercase">
            {format.longDay.format(day.date)}
          </span>
          <span>{t("m03ScheduleHolidayTag", { name })}</span>
        </li>
      ))}
    </ul>
  ) : null;

  const dayLabel = (day: CalendarDay) => {
    const count = (byDay.get(day.key) ?? []).length;
    const holiday = holidayOf.get(day.key);
    return [
      format.longDay.format(day.date),
      day.key === today ? t("m03ScheduleToday") : null,
      t("m03ScheduleDayLessons", { count }),
      holiday ? t("m03ScheduleHolidayTag", { name: holiday }) : null,
    ]
      .filter(Boolean)
      .join(" · ");
  };

  const dayPanel = items.length ? (
    <DayPanel
      day={selectedDay}
      label={format.longDay.format(selectedDay.date)}
      isToday={selectedKey === today}
      holiday={holidayOf.get(selectedKey)}
      items={byDay.get(selectedKey) ?? []}
      now={now}
    />
  ) : (
    <div className="p-4">{empty}</div>
  );

  const weekGrid = (
    <div
      role="table"
      aria-label={t("m03ScheduleViewWeek")}
      className="grid grid-cols-[4.5rem_repeat(7,minmax(0,1fr))]"
    >
      <div role="row" className="contents">
        <div role="columnheader" className="border-b" />
        {days.map((day) => {
          const isToday = day.key === today;
          const holiday = holidayOf.get(day.key);
          return (
            <div
              key={day.key}
              role="columnheader"
              aria-label={dayLabel(day)}
              className={cn(
                "flex min-w-0 flex-col items-center gap-0.5 border-b border-l py-2",
                isToday && "bg-primary/5",
                holiday && "bg-rose-50 dark:bg-rose-400/10",
              )}
            >
              <span
                className={cn(
                  "text-xs font-medium text-muted-foreground uppercase",
                  isToday && "text-primary",
                )}
              >
                {format.weekday.format(day.date)}
              </span>
              <span
                className={cn(
                  "grid size-8 place-items-center rounded-full text-base font-semibold tabular-nums",
                  isToday && "bg-primary text-primary-foreground",
                )}
              >
                {format.dayNum.format(day.date)}
              </span>
              {holiday ? (
                <span
                  title={holiday}
                  className="flex max-w-full items-center gap-1 truncate px-1 text-[10px] font-medium text-rose-700 dark:text-rose-300"
                >
                  <CalendarOff aria-hidden className="size-3 shrink-0" />
                  <span className="truncate">{holiday}</span>
                </span>
              ) : null}
            </div>
          );
        })}
      </div>
      {PERIODS.map((period, index) => {
        const Icon = period.icon;
        const last = index === PERIODS.length - 1;
        const quiet = !items.some((item) => periodOf(item) === period.id);
        return (
          <div key={period.id} role="row" className="contents">
            <div
              role="rowheader"
              className={cn(
                "flex items-center justify-center gap-1 px-1 text-center",
                quiet ? "py-2" : "flex-col justify-start py-3",
                !last && "border-b",
              )}
            >
              <Icon aria-hidden className="size-4 text-muted-foreground" />
              <span className="text-xs font-semibold">{t(period.label)}</span>
              {quiet ? null : (
                <span className="text-[10px] text-muted-foreground tabular-nums">
                  {period.range}
                </span>
              )}
            </div>
            {days.map((day) => {
              const rows = (byDay.get(day.key) ?? []).filter(
                (item) => periodOf(item) === period.id,
              );
              return (
                <div
                  key={day.key}
                  role="cell"
                  className={cn(
                    "grid min-w-0 content-start gap-2 border-l p-1.5",
                    quiet ? "min-h-10" : "min-h-24",
                    !last && "border-b",
                    day.key === today && "bg-primary/5",
                    holidayOf.has(day.key) &&
                      "bg-rose-50/50 dark:bg-rose-400/5",
                  )}
                >
                  {rows.map((item) => (
                    <LessonCard key={item.id} item={item} now={now} compact />
                  ))}
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );

  const weekdayHeader = (
    <div aria-hidden className="grid grid-cols-7 border-b bg-muted/30">
      {days.slice(0, 7).map((day) => (
        <span
          key={day.key}
          className="py-2 text-center text-[11px] font-semibold tracking-wide text-muted-foreground uppercase"
        >
          {format.weekday.format(day.date)}
        </span>
      ))}
    </div>
  );

  // Dải 7 ngày (kiểu Tuần) và lưới tháng thu gọn trên điện thoại dùng chung ô.
  const compactCell = (day: CalendarDay, tall: boolean) => {
    const rows = byDay.get(day.key) ?? [];
    const isSelected = day.key === selectedKey;
    const isToday = day.key === today;
    const holiday = holidayOf.has(day.key);
    return (
      <button
        key={day.key}
        type="button"
        aria-pressed={isSelected}
        aria-label={dayLabel(day)}
        onClick={() => calendar.select(day.key)}
        className={cn(
          "relative flex min-w-0 flex-col items-center gap-1 rounded-xl outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50",
          tall ? "py-2" : "py-1.5",
          isSelected
            ? "bg-primary/10 ring-1 ring-primary/50"
            : holiday
              ? "bg-rose-50 hover:bg-rose-100 dark:bg-rose-400/10 dark:hover:bg-rose-400/15"
              : "hover:bg-muted",
          !day.inPeriod && "opacity-40",
        )}
      >
        {tall ? (
          <span
            className={cn(
              "text-[11px] font-medium text-muted-foreground uppercase",
              isToday && "text-primary",
            )}
          >
            {format.weekday.format(day.date)}
          </span>
        ) : null}
        <span
          className={cn(
            "grid size-7 place-items-center rounded-full text-sm font-semibold tabular-nums",
            isToday && "bg-primary text-primary-foreground",
          )}
        >
          {format.dayNum.format(day.date)}
        </span>
        <span aria-hidden className="flex h-1.5 items-center gap-0.5">
          {rows.slice(0, 3).map((item) => (
            <span
              key={item.id}
              className={cn(
                "size-1.5 rounded-full",
                CATEGORY_STYLE[lessonCategory(item)].dot,
              )}
            />
          ))}
          {rows.length > 3 ? (
            <span className="text-[9px] leading-none font-bold text-muted-foreground">
              +
            </span>
          ) : null}
        </span>
        {holiday ? (
          <CalendarOff
            aria-hidden
            className="absolute top-1 right-1 size-2.5 text-rose-600 dark:text-rose-300"
          />
        ) : null}
      </button>
    );
  };

  const monthGrid = (
    <div
      role="group"
      aria-label={t("m03ScheduleViewMonth")}
      className="grid grid-cols-7"
    >
      {days.map((day) => {
        const rows = byDay.get(day.key) ?? [];
        const isSelected = day.key === selectedKey;
        const isToday = day.key === today;
        const holiday = holidayOf.get(day.key);
        const shown = rows.slice(0, 3);
        return (
          <div
            key={day.key}
            className={cn(
              "flex min-h-32 min-w-0 flex-col gap-1 border-b border-l p-1.5 [&:nth-child(7n+1)]:border-l-0",
              !day.inPeriod && "bg-muted/40",
              holiday && "bg-rose-50/70 dark:bg-rose-400/5",
              isToday && "bg-primary/5",
              isSelected && "ring-2 ring-primary/50 ring-inset",
            )}
          >
            <div className="flex min-w-0 items-center gap-1">
              <button
                type="button"
                aria-label={dayLabel(day)}
                onClick={() => calendar.select(day.key)}
                className={cn(
                  "grid size-7 shrink-0 place-items-center rounded-full text-sm font-semibold tabular-nums outline-none transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50",
                  !day.inPeriod && "text-muted-foreground",
                  isToday &&
                    "bg-primary text-primary-foreground hover:bg-primary/90",
                )}
              >
                {format.dayNum.format(day.date)}
              </button>
              {holiday ? (
                <span
                  title={holiday}
                  className="flex min-w-0 items-center gap-1 text-[10px] font-medium text-rose-700 dark:text-rose-300"
                >
                  <CalendarOff aria-hidden className="size-3 shrink-0" />
                  <span className="truncate">{holiday}</span>
                </span>
              ) : null}
            </div>
            {shown.map((item) => (
              <LessonChip key={item.id} item={item} now={now} />
            ))}
            {rows.length > shown.length ? (
              <button
                type="button"
                onClick={() => calendar.select(day.key)}
                className="self-start rounded px-1.5 text-xs font-medium text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                {t("m03ScheduleMore", { count: rows.length - shown.length })}
              </button>
            ) : null}
          </div>
        );
      })}
    </div>
  );

  const legend = <CalendarLegend draft={items.some((item) => item.draft)} />;

  if (view === "week")
    return (
      <>
        {strip}
        <div className="hidden xl:block">
          {weekGrid}
          {items.length ? null : <div className="border-t p-4">{empty}</div>}
        </div>
        <div className="xl:hidden">
          <div className="grid grid-cols-7 gap-1 border-b p-2">
            {days.map((day) => compactCell(day, true))}
          </div>
          {dayPanel}
        </div>
        {legend}
      </>
    );

  return (
    <>
      {strip}
      <div className="hidden lg:block">
        {weekdayHeader}
        {monthGrid}
      </div>
      <div className="lg:hidden">
        {weekdayHeader}
        <div className="grid grid-cols-7 gap-1 border-b p-2">
          {days.map((day) => compactCell(day, false))}
        </div>
      </div>
      {dayPanel}
      {legend}
    </>
  );
}

/** Các buổi của một ngày, nhóm theo Sáng/Chiều/Tối. */
function DayPanel({
  day,
  label,
  isToday,
  holiday,
  items,
  now,
}: {
  day: CalendarDay;
  label: string;
  isToday: boolean;
  holiday?: string;
  items: CalendarItem[];
  now: number;
}) {
  const t = useTranslations();
  return (
    <section
      aria-label={label}
      className="grid gap-3 px-3 py-4 sm:px-4"
      data-day={day.key}
    >
      <h3 className="flex flex-wrap items-center gap-2 text-sm font-semibold">
        <span className="first-letter:uppercase">{label}</span>
        {isToday ? (
          <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
            {t("m03ScheduleToday")}
          </span>
        ) : null}
        {holiday ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 text-xs font-medium text-rose-700 dark:bg-rose-400/10 dark:text-rose-300">
            <CalendarOff aria-hidden className="size-3 shrink-0" />
            {t("m03ScheduleHolidayTag", { name: holiday })}
          </span>
        ) : null}
        {items.length ? (
          <span className="ml-auto text-xs font-normal text-muted-foreground">
            {t("m03ScheduleDayLessons", { count: items.length })}
          </span>
        ) : null}
      </h3>
      {items.length ? (
        PERIODS.map((period) => {
          const rows = items.filter((item) => periodOf(item) === period.id);
          if (!rows.length) return null;
          const Icon = period.icon;
          return (
            <div key={period.id} className="grid gap-1.5">
              <h4 className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <Icon aria-hidden className="size-3.5" />
                {t(period.label)}
              </h4>
              <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {rows.map((item) => (
                  <LessonCard key={item.id} item={item} now={now} />
                ))}
              </div>
            </div>
          );
        })
      ) : (
        <p className="rounded-xl border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
          {t("m03ScheduleDayEmpty")}
        </p>
      )}
    </section>
  );
}

/** Thẻ buổi đầy đủ: giờ, lớp, nội dung, nơi học, huy hiệu, nút hành động. */
function LessonCard({
  item,
  now,
  compact = false,
}: {
  item: CalendarItem;
  now: number;
  compact?: boolean;
}) {
  const t = useTranslations();
  const start = new Date(item.startsAt).getTime();
  const end = new Date(item.endsAt).getTime();
  const live = !item.cancelled && now >= start && now < end;
  const past = now >= end;
  const category = lessonCategory(item);
  const style = CATEGORY_STYLE[category];
  const PlaceIcon = item.mode === "ONLINE" ? Video : MapPin;
  const body = (
    <>
      {/* Cột hẹp: nhãn "Đang học" rơi xuống dòng riêng, không bẻ chữ. */}
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <span
          className={cn(
            "text-sm font-semibold whitespace-nowrap tabular-nums",
            item.cancelled && "line-through",
          )}
        >
          {item.timeLabel}
        </span>
        {live ? (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-primary px-1.5 py-0.5 text-[10px] leading-none font-semibold whitespace-nowrap text-primary-foreground uppercase">
            <span
              aria-hidden
              className="size-1.5 animate-pulse rounded-full bg-current"
            />
            {t("m03ScheduleLive")}
          </span>
        ) : null}
      </div>
      <p
        className={cn(
          "font-medium break-words",
          compact ? "text-xs" : "text-sm",
          item.cancelled && "line-through",
        )}
      >
        {item.title}
      </p>
      {item.subtitle ? (
        <p className="truncate text-xs text-muted-foreground">
          {item.subtitle}
        </p>
      ) : null}
      <p className="flex items-center gap-1 truncate text-xs text-muted-foreground">
        <PlaceIcon aria-hidden className="size-3 shrink-0" />
        <span className="truncate">{item.place}</span>
      </p>
      {item.badge ? (
        <div className="flex flex-wrap gap-1">{item.badge}</div>
      ) : null}
    </>
  );
  return (
    <div
      className={cn(
        "grid gap-1 rounded-lg border border-l-4 p-2.5 text-left transition-shadow",
        style.card,
        item.draft && "border-dashed",
        item.cancelled ? "opacity-75" : past && "opacity-60",
        live && "ring-2 ring-primary/60",
        (item.href || item.onSelect) &&
          "cursor-pointer hover:shadow-md hover:brightness-[0.98] dark:hover:brightness-110",
      )}
    >
      <span className="sr-only">{t(style.label)}</span>
      {item.onSelect ? (
        <button
          type="button"
          onClick={item.onSelect}
          className="grid gap-1 rounded-sm text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          {body}
        </button>
      ) : item.href ? (
        <a href={item.href} className="grid gap-1 outline-none">
          {body}
        </a>
      ) : (
        body
      )}
      {item.action ? (
        <div className={cn("pt-1", compact && "grid *:w-full")}>
          {item.action}
        </div>
      ) : null}
    </div>
  );
}

/** Thẻ gọn trong ô lịch tháng: giờ bắt đầu + tên lớp, màu theo loại buổi. */
function LessonChip({ item, now }: { item: CalendarItem; now: number }) {
  const t = useTranslations();
  const category = lessonCategory(item);
  const style = CATEGORY_STYLE[category];
  const past = now >= new Date(item.endsAt).getTime();
  const className = cn(
    "flex w-full min-w-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-left text-xs outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50",
    style.chip,
    item.draft && "outline-1 outline-current/40 outline-dashed",
    past && !item.cancelled && "opacity-60",
  );
  const content = (
    <>
      <span
        aria-hidden
        className={cn("size-1.5 shrink-0 rounded-full", style.dot)}
      />
      <span className="shrink-0 font-semibold tabular-nums">
        {startLabel(item)}
      </span>
      <span className="truncate">{item.title}</span>
      <span className="sr-only">{` · ${t(style.label)} · ${item.timeLabel}`}</span>
    </>
  );
  const title = `${item.timeLabel} · ${item.title} · ${t(style.label)}`;
  if (item.onSelect)
    return (
      <button
        type="button"
        title={title}
        onClick={item.onSelect}
        className={className}
      >
        {content}
      </button>
    );
  if (item.href)
    return (
      <a href={item.href} title={title} className={className}>
        {content}
      </a>
    );
  return (
    <span title={title} className={className}>
      {content}
    </span>
  );
}

/** Chú thích màu dưới lịch. */
function CalendarLegend({ draft }: { draft: boolean }) {
  const t = useTranslations();
  const swatch = "h-3.5 w-6 shrink-0 rounded-[4px] border border-l-4";
  return (
    <div className="flex flex-col gap-2 border-t bg-muted/30 px-4 py-3 sm:flex-row sm:items-center sm:gap-4">
      <span className="text-xs font-semibold text-foreground">
        {t("m03ScheduleLegend")}
      </span>
      <ul className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs text-muted-foreground sm:flex sm:flex-wrap">
        {CATEGORIES.map((category) => {
          const style = CATEGORY_STYLE[category];
          const Icon = style.icon;
          return (
            <li key={category} className="flex items-center gap-1.5">
              <span aria-hidden className={cn(swatch, style.card)} />
              <Icon aria-hidden className="size-3.5 shrink-0" />
              {t(style.label)}
            </li>
          );
        })}
        <li className="flex items-center gap-1.5">
          <span
            aria-hidden
            className="h-3.5 w-6 shrink-0 rounded-[4px] border border-rose-200 bg-rose-100 dark:border-rose-400/30 dark:bg-rose-400/15"
          />
          <CalendarOff aria-hidden className="size-3.5 shrink-0" />
          {t("m03ScheduleLegendHoliday")}
        </li>
        {draft ? (
          <li className="flex items-center gap-1.5">
            <span
              aria-hidden
              className={cn(
                swatch,
                "border-dashed border-l-muted-foreground bg-background",
              )}
            />
            {t("m03ScheduleLegendDraft")}
          </li>
        ) : null}
      </ul>
    </div>
  );
}

/**
 * Khối "Buổi tiếp theo": buổi sắp diễn ra gần nhất (hoặc đang diễn ra),
 * đếm ngược theo phút, kèm nút hành động (vào lớp / mở phòng).
 */
export function NextLessonCard({
  item,
  action,
}: {
  item: CalendarItem | null;
  action?: React.ReactNode;
}) {
  const t = useTranslations();
  const format = useFormatter();
  const locale = useLocale();
  const now = useNow();
  if (!item) return null;
  const start = new Date(item.startsAt);
  const live = now >= start.getTime();
  const Icon = item.mode === "ONLINE" ? Video : MapPin;
  const style = CATEGORY_STYLE[lessonCategory(item)];
  const day = new Intl.DateTimeFormat(locale, {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(start);
  return (
    <section className="mb-4 flex flex-col gap-3 overflow-hidden rounded-2xl border bg-linear-to-br from-primary/12 via-primary/5 to-transparent p-4 shadow-xs sm:flex-row sm:items-center sm:gap-4 sm:p-5">
      <div className="grid min-w-36 gap-0.5">
        <span className="text-xs font-semibold tracking-wide text-primary uppercase">
          {live ? t("m03ScheduleLiveNow") : t("m03ScheduleNextLesson")}
        </span>
        <span className="text-xl font-semibold tabular-nums sm:text-2xl">
          {live
            ? t("m03ScheduleEndsIn", {
                time: format.relativeTime(new Date(item.endsAt), now),
              })
            : format.relativeTime(start, now)}
        </span>
      </div>
      <div className="min-w-0 flex-1 border-t pt-3 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-4">
        <p className="flex items-center gap-2 font-semibold">
          <span
            aria-hidden
            className={cn("size-2.5 rounded-full", style.dot)}
          />
          <span className="truncate">{item.title}</span>
        </p>
        <p className="text-sm text-muted-foreground first-letter:uppercase">
          {day} · <span className="tabular-nums">{item.timeLabel}</span>
        </p>
        <p className="flex items-center gap-1 text-sm text-muted-foreground">
          <Icon aria-hidden className="size-3.5" />
          {item.place}
        </p>
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </section>
  );
}
