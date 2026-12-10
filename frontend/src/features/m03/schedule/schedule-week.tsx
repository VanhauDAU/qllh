"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import {
  CalendarDays,
  CalendarOff,
  ChevronLeft,
  ChevronRight,
  LayoutList,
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

export type CalendarView = "week" | "list";

/** Trạng thái tuần đang xem: dịch tuần, về hôm nay, nhảy tới ngày bất kỳ. */
export function useWeek() {
  const [weekStart, setWeekStart] = useState(() => mondayOf(new Date()));
  const [view, setView] = useState<CalendarView>("week");
  // Ngày "hôm nay" và nhãn tuần phụ thuộc giờ máy người xem: chỉ dựng sau
  // khi chạy trên trình duyệt để tránh lệch hydration khi server khác múi giờ.
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const viewerTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const range = useMemo(
    () => ({
      from: weekStart,
      to: new Date(weekStart.getTime() + 7 * DAY),
    }),
    [weekStart],
  );
  const days = useMemo(
    () =>
      Array.from({ length: 7 }, (_, index) => {
        const date = new Date(weekStart);
        date.setDate(date.getDate() + index);
        return { date, key: localDateKey(date, viewerTz) };
      }),
    [weekStart, viewerTz],
  );
  const offset = Math.round(
    (weekStart.getTime() - mondayOf(new Date()).getTime()) / (7 * DAY),
  );
  return {
    ready,
    weekStart,
    range,
    days,
    offset,
    view,
    setView,
    today: localDateKey(new Date(), viewerTz),
    shift: (weeks: number) =>
      setWeekStart((current) => {
        const next = new Date(current);
        next.setDate(next.getDate() + weeks * 7);
        return next;
      }),
    goTo: (date: Date) => setWeekStart(mondayOf(date)),
  };
}
export type WeekState = ReturnType<typeof useWeek>;

/**
 * Thanh điều hướng tuần: [‹ | khoảng ngày (bấm để chọn ngày) | ›], nhãn
 * tương đối (Tuần này/Tuần sau…), nút Hôm nay khi đang ở tuần khác,
 * chuyển kiểu xem Tuần/Danh sách.
 */
export function WeekToolbar({
  week,
  children,
}: {
  week: WeekState;
  /** Bộ lọc đặt bên phải. */
  children?: React.ReactNode;
}) {
  const t = useTranslations();
  const format = useFormatter();
  const dateRef = useRef<HTMLInputElement>(null);
  const last = week.days[6]!.date;
  const label = format.dateTimeRange(week.days[0]!.date, last, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  const relative =
    week.offset === 0
      ? t("m03ScheduleThisWeek")
      : week.offset === 1
        ? t("m03ScheduleNextWeekLabel")
        : week.offset === -1
          ? t("m03ScheduleLastWeek")
          : week.offset > 0
            ? t("m03ScheduleWeeksAhead", { count: week.offset })
            : t("m03ScheduleWeeksAgo", { count: -week.offset });
  return (
    <div className="flex flex-col gap-3 border-b p-3 sm:p-4 2xl:flex-row 2xl:items-end">
      <div className="flex items-center gap-2 sm:flex-wrap">
        <div className="flex min-w-0 flex-1 items-stretch overflow-hidden rounded-xl border bg-background shadow-xs sm:inline-flex sm:flex-none">
          <button
            type="button"
            aria-label={t("m03SchedulePrevWeek")}
            onClick={() => week.shift(-1)}
            className="grid w-10 place-items-center text-muted-foreground transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:bg-muted"
          >
            <ChevronLeft aria-hidden className="size-4" />
          </button>
          <label className="relative flex min-w-0 flex-1 cursor-pointer sm:min-w-48 flex-col items-center justify-center border-x px-4 py-1.5 text-center transition-colors hover:bg-muted">
            <span className="text-sm font-semibold tabular-nums">
              {week.ready ? label : "\u00a0"}
            </span>
            <span
              className={cn(
                "text-xs",
                week.offset === 0
                  ? "font-medium text-primary"
                  : "text-muted-foreground",
              )}
            >
              {week.ready ? relative : "\u00a0"}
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
                  week.goTo(new Date(`${event.target.value}T12:00:00`));
              }}
            />
          </label>
          <button
            type="button"
            aria-label={t("m03ScheduleNextWeek")}
            onClick={() => week.shift(1)}
            className="grid w-10 place-items-center text-muted-foreground transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:bg-muted"
          >
            <ChevronRight aria-hidden className="size-4" />
          </button>
        </div>
        {week.offset !== 0 ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => week.goTo(new Date())}
          >
            {t("m03ScheduleToday")}
          </Button>
        ) : null}
        <div
          role="radiogroup"
          aria-label={t("m03ScheduleView")}
          className="inline-flex rounded-xl border bg-muted/50 p-0.5"
        >
          {(
            [
              ["week", CalendarDays, "m03ScheduleViewWeek"],
              ["list", LayoutList, "m03ScheduleViewList"],
            ] as const
          ).map(([value, Icon, key]) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={week.view === value}
              // Điện thoại ẩn chữ, chỉ còn biểu tượng: vẫn phải có tên truy cập.
              aria-label={t(key)}
              onClick={() => week.setView(value)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-sm transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                week.view === value
                  ? "bg-background font-medium shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Icon aria-hidden className="size-4" />
              <span className="hidden sm:inline">{t(key)}</span>
            </button>
          ))}
        </div>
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

/** Màu cố định theo lớp để nhận ra lớp trong lịch tuần (sáng/tối đều rõ). */
const PALETTE = [
  "border-l-sky-500 bg-sky-50 dark:bg-sky-400/10",
  "border-l-violet-500 bg-violet-50 dark:bg-violet-400/10",
  "border-l-emerald-500 bg-emerald-50 dark:bg-emerald-400/10",
  "border-l-amber-500 bg-amber-50 dark:bg-amber-400/10",
  "border-l-rose-500 bg-rose-50 dark:bg-rose-400/10",
  "border-l-teal-500 bg-teal-50 dark:bg-teal-400/10",
  "border-l-indigo-500 bg-indigo-50 dark:bg-indigo-400/10",
  "border-l-orange-500 bg-orange-50 dark:bg-orange-400/10",
];
const DOT = [
  "bg-sky-500",
  "bg-violet-500",
  "bg-emerald-500",
  "bg-amber-500",
  "bg-rose-500",
  "bg-teal-500",
  "bg-indigo-500",
  "bg-orange-500",
];
export function classTone(index: number) {
  return {
    card: PALETTE[index % PALETTE.length]!,
    dot: DOT[index % DOT.length]!,
  };
}

/** Một buổi trong lịch tuần (đã chuẩn hóa từ dữ liệu giáo viên/học viên). */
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
  tone: number;
  cancelled: boolean;
  draft: boolean;
  badge?: React.ReactNode;
  href?: string;
  /** Bấm thẻ để mở chi tiết tại chỗ (ưu tiên hơn `href`). */
  onSelect?: () => void;
  action?: React.ReactNode;
};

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
 * Lịch 7 cột (màn rộng) hoặc danh sách theo ngày (màn hẹp / kiểu Danh sách).
 * Ngày nghỉ (nếu có) được tô và ghi tên ở đầu cột/ngày — chỉ hiển thị (Q08).
 */
export function WeekCalendar({
  week,
  items,
  empty,
  holidays = [],
}: {
  week: WeekState;
  items: CalendarItem[];
  empty: React.ReactNode;
  holidays?: readonly CalendarHoliday[];
}) {
  const t = useTranslations();
  const locale = useLocale();
  const now = useNow();
  const byDay = useMemo(() => {
    const map = new Map<string, CalendarItem[]>();
    for (const item of items)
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
  const weekHolidays = week.days.flatMap((day) => {
    const name = holidayOf.get(day.key);
    return name ? [{ day, name }] : [];
  });
  const weekday = new Intl.DateTimeFormat(locale, { weekday: "short" });
  const dayNum = new Intl.DateTimeFormat(locale, { day: "numeric" });
  const longDay = new Intl.DateTimeFormat(locale, {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

  const strip = weekHolidays.length ? (
    <ul className="flex flex-wrap gap-2 border-b bg-rose-50/60 px-4 py-2 text-sm dark:bg-rose-400/5">
      {weekHolidays.map(({ day, name }) => (
        <li
          key={day.key}
          className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-background px-2.5 py-0.5 text-rose-700 dark:border-rose-400/30 dark:text-rose-300"
        >
          <CalendarOff aria-hidden className="size-3.5" />
          <span className="font-medium first-letter:uppercase">
            {longDay.format(day.date)}
          </span>
          <span>{t("m03ScheduleHolidayTag", { name })}</span>
        </li>
      ))}
    </ul>
  ) : null;

  if (!items.length)
    return (
      <>
        {strip}
        <div className="p-4">{empty}</div>
      </>
    );

  const card = (item: CalendarItem, compact: boolean) => {
    const start = new Date(item.startsAt).getTime();
    const end = new Date(item.endsAt).getTime();
    const live = !item.cancelled && now >= start && now < end;
    const past = now >= end;
    const Icon = item.mode === "ONLINE" ? Video : MapPin;
    const tone = classTone(item.tone);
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
        <p className="truncate text-xs text-muted-foreground">
          {item.subtitle}
        </p>
        <p className="flex items-center gap-1 truncate text-xs text-muted-foreground">
          <Icon aria-hidden className="size-3 shrink-0" />
          <span className="truncate">{item.place}</span>
        </p>
        {item.badge ? (
          <div className="flex flex-wrap gap-1">{item.badge}</div>
        ) : null}
      </>
    );
    return (
      <div
        key={item.id}
        className={cn(
          "grid gap-1 rounded-lg border border-l-4 p-2.5 text-left transition-shadow",
          tone.card,
          item.draft && "border-dashed",
          (item.cancelled || past) && "opacity-60",
          live && "ring-2 ring-primary/60",
          (item.href || item.onSelect) &&
            "cursor-pointer hover:shadow-md hover:brightness-[0.98] dark:hover:brightness-110",
        )}
      >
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
  };

  const list = (
    <ol className="divide-y">
      {week.days
        .filter((day) => byDay.has(day.key) || holidayOf.has(day.key))
        .map((day) => (
          <li
            key={day.key}
            className="grid gap-2 px-4 py-3 sm:grid-cols-[9rem_1fr]"
          >
            <h3
              className={cn(
                "text-sm font-semibold first-letter:uppercase",
                day.key === week.today && "text-primary",
              )}
            >
              {longDay.format(day.date)}
              {day.key === week.today ? (
                <span className="block text-xs font-medium">
                  {t("m03ScheduleToday")}
                </span>
              ) : null}
              {holidayOf.has(day.key) ? (
                <span className="mt-0.5 flex items-center gap-1 text-xs font-medium text-rose-700 dark:text-rose-300">
                  <CalendarOff aria-hidden className="size-3 shrink-0" />
                  {t("m03ScheduleHolidayTag", {
                    name: holidayOf.get(day.key)!,
                  })}
                </span>
              ) : null}
            </h3>
            <div className="grid gap-3">
              {PERIODS.map((period) => {
                const rows = (byDay.get(day.key) ?? []).filter(
                  (item) => periodOf(item) === period.id,
                );
                if (!rows.length) return null;
                const Icon = period.icon;
                return (
                  <div key={period.id} className="grid gap-1.5">
                    <h4 className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                      <Icon aria-hidden className="size-3.5" />
                      {t(period.label)}
                    </h4>
                    <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                      {rows.map((item) => card(item, false))}
                    </div>
                  </div>
                );
              })}
            </div>
          </li>
        ))}
    </ol>
  );

  if (week.view === "list")
    return (
      <>
        {strip}
        {list}
      </>
    );
  return (
    <>
      {strip}
      <div className="md:hidden">{list}</div>
      <div className="hidden overflow-x-auto md:block">
        <div
          role="table"
          aria-label={t("m03ScheduleViewWeek")}
          className="grid min-w-[56rem] grid-cols-[5.5rem_repeat(7,minmax(0,1fr))]"
        >
          <div role="row" className="contents">
            <div role="columnheader" className="border-b" />
            {week.days.map((day) => {
              const today = day.key === week.today;
              const holiday = holidayOf.get(day.key);
              return (
                <div
                  key={day.key}
                  role="columnheader"
                  aria-label={
                    holiday
                      ? `${longDay.format(day.date)} · ${t("m03ScheduleHolidayTag", { name: holiday })}`
                      : longDay.format(day.date)
                  }
                  className={cn(
                    "flex min-w-0 flex-col items-center gap-0.5 border-b border-l py-2",
                    today && "bg-primary/5",
                    holiday && "bg-rose-50 dark:bg-rose-400/10",
                  )}
                >
                  <span
                    className={cn(
                      "text-xs font-medium text-muted-foreground uppercase",
                      today && "text-primary",
                    )}
                  >
                    {weekday.format(day.date)}
                  </span>
                  <span
                    className={cn(
                      "grid size-8 place-items-center rounded-full text-base font-semibold tabular-nums",
                      today && "bg-primary text-primary-foreground",
                    )}
                  >
                    {dayNum.format(day.date)}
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
                  <span className="text-xs font-semibold">
                    {t(period.label)}
                  </span>
                  {quiet ? null : (
                    <span className="text-[10px] text-muted-foreground tabular-nums">
                      {period.range}
                    </span>
                  )}
                </div>
                {week.days.map((day) => {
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
                        day.key === week.today && "bg-primary/5",
                        holidayOf.has(day.key) &&
                          "bg-rose-50/50 dark:bg-rose-400/5",
                      )}
                    >
                      {rows.map((item) => card(item, true))}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    </>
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
  const tone = classTone(item.tone);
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
          <span aria-hidden className={cn("size-2.5 rounded-full", tone.dot)} />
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
