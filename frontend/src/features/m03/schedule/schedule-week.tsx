"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import {
  AlertTriangle,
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
import { calendarDate } from "./calendar-url";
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
export type CalendarSelection = {
  view: CalendarView;
  anchor: string | null;
  selected: string | null;
};
const defaultSelection: CalendarSelection = {
  view: "week",
  anchor: null,
  selected: null,
};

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
export function useCalendar(options?: {
  initial: CalendarSelection;
  /** Có callback: đọc trạng thái từ caller để Back/Forward khôi phục đúng lịch. */
  onChange?: (next: CalendarSelection) => void;
}) {
  const [local, setLocal] = useState(options?.initial ?? defaultSelection);
  const selection = options?.onChange ? options.initial : local;
  const { view } = selection;
  const anchor = useMemo(
    () => calendarDate(selection.anchor) ?? startOfDay(new Date()),
    [selection.anchor],
  );
  const change = (next: CalendarSelection) => {
    if (options?.onChange) options.onChange(next);
    else setLocal(next);
  };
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

  const selected = days.some((day) => day.key === selection.selected)
    ? selection.selected
    : null;
  const keyOf = (date: Date) => localDateKey(date, viewerTz);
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
    select: (key: string | null) => change({ ...selection, selected: key }),
    /** Đổi kiểu xem, giữ ngày đang chọn trong khoảng mới. */
    setView: (next: CalendarView) => {
      change({ view: next, anchor: selected ?? selection.anchor, selected });
    },
    /** Lùi/tiến `steps` tuần hoặc tháng tùy kiểu xem. */
    shift: (steps: number) => {
      const next =
        view === "week"
          ? addDays(anchor, steps * 7)
          : new Date(anchor.getFullYear(), anchor.getMonth() + steps, 1);
      change({ view, anchor: keyOf(next), selected: null });
    },
    goTo: (date: Date) => {
      const key = keyOf(date);
      change({ view, anchor: key, selected: key });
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
  /**
   * Hiện dòng nơi học trên thẻ. Mặc định chỉ buổi trực tiếp (địa điểm); buổi
   * trực tuyến bình thường đã thể hiện bằng màu vạch và biểu tượng.
   */
  showPlace?: boolean;
  cancelled: boolean;
  /** Buổi học bù (kind MAKEUP). */
  makeup: boolean;
  draft: boolean;
  /** Nhãn phụ gọn (trạng thái, loại buổi), hiện thành một dòng chữ nhỏ. */
  tags?: string[];
  /** Cảnh báo (trùng ngày nghỉ, trùng lịch): chữ màu hổ phách. */
  warnings?: { text: string; title?: string }[];
  href?: string;
  /** Bấm thẻ để mở chi tiết tại chỗ (ưu tiên hơn `href`). */
  onSelect?: () => void;
  action?: React.ReactNode;
};

/**
 * Loại thẻ quyết định màu: đã hủy > học bù > trực tuyến/trực tiếp. Màu chỉ
 * dùng cho vạch mảnh bên trái thẻ và chấm nhỏ; luôn đi kèm biểu tượng/nhãn
 * nên không chỉ dựa vào màu để phân biệt.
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
    bar: "border-l-sky-500 dark:border-l-sky-400",
    dot: "bg-sky-500 dark:bg-sky-400",
    icon: Video,
    label: "m03ScheduleLegendOnline",
  },
  inPerson: {
    bar: "border-l-emerald-500 dark:border-l-emerald-400",
    dot: "bg-emerald-500 dark:bg-emerald-400",
    icon: MapPin,
    label: "m03ScheduleLegendInPerson",
  },
  makeup: {
    bar: "border-l-violet-500 dark:border-l-violet-400",
    dot: "bg-violet-500 dark:bg-violet-400",
    icon: History,
    label: "m03ScheduleLegendMakeup",
  },
  cancelled: {
    bar: "border-l-red-400 dark:border-l-red-400/80",
    dot: "bg-red-400 dark:bg-red-400/80",
    icon: Ban,
    label: "m03ScheduleLegendCancelled",
  },
} as const satisfies Record<
  LessonCategory,
  { bar: string; dot: string; icon: typeof Video; label: string }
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
function timeParts(item: CalendarItem) {
  const [start = item.timeLabel, end = ""] = item.timeLabel.split("–");
  return { start, end };
}

function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/** Độ rộng thật của khung lịch (đổi theo cửa sổ, thanh bên đóng/mở). */
function useElementWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    setWidth(element.getBoundingClientRect().width);
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWidth(entry.contentRect.width);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

const REM = 16;
/** Cột ngày trống: hẹp, nhường chỗ cho cột có buổi. */
const EMPTY_MIN = 2.75;
/** Lưới chỉ dùng khi khung đủ rộng; hẹp hơn thì chuyển sang danh sách. */
const GRID_MIN_WIDTH = 640;

/**
 * Cột co giãn theo ngày có buổi: ngày trống chỉ chiếm ~0,3 phần (tối thiểu
 * 2,75rem), ngày có buổi tối thiểu `busyMin` rem để thẻ không bị ép vỡ chữ.
 * Tuần không có buổi nào: chia đều.
 */
function dayColumns(busy: boolean[], busyMin: number, header = 0) {
  const any = busy.some(Boolean);
  const tracks = busy.map((value) =>
    !any
      ? "minmax(0,1fr)"
      : value
        ? `minmax(${busyMin}rem,1fr)`
        : `minmax(${EMPTY_MIN}rem,0.3fr)`,
  );
  const minRem =
    header +
    busy.reduce((sum, value) => sum + (any && value ? busyMin : EMPTY_MIN), 0);
  return {
    template: [header ? `${header}rem` : "", ...tracks]
      .filter(Boolean)
      .join(" "),
    minWidth: Math.max(GRID_MIN_WIDTH, minRem * REM),
  };
}

/** Ngày nghỉ hiển thị trên lịch: ngày địa phương "YYYY-MM-DD" và tên. */
export type CalendarHoliday = { date: string; name: string };

/**
 * Lịch Tuần/Tháng dùng chung cho cổng giáo viên và học viên.
 * - Tuần, khung rộng: lưới 7 cột × Sáng/Chiều/Tối; cột ngày trống hẹp lại.
 *   Khung hẹp (điện thoại, màn nhỏ có thanh bên): danh sách theo ngày, các
 *   ngày trống liền nhau gộp thành một dòng.
 * - Tháng, khung rộng: lưới tháng (giờ + tên lớp); khung hẹp: lưới chấm màu.
 *   Chi tiết ngày đang chọn hiện bên dưới.
 * Màu chỉ ở vạch mảnh bên trái thẻ theo loại buổi, có chú thích cuối lịch.
 * Ngày nghỉ ghi tên ở đầu cột/ngày — chỉ hiển thị (Q08).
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
  const [box, width] = useElementWidth<HTMLDivElement>();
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
      shortDay: new Intl.DateTimeFormat(locale, {
        weekday: "short",
        day: "numeric",
        month: "numeric",
      }),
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

  const weekCols = dayColumns(
    days.map((day) => byDay.has(day.key)),
    8,
    3.5,
  );
  const monthCols = dayColumns(
    Array.from({ length: 7 }, (_, column) =>
      days.some((day, index) => index % 7 === column && byDay.has(day.key)),
    ),
    6,
  );
  const wide = width >= (view === "week" ? weekCols : monthCols).minWidth;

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

  const weekGrid = (
    <div
      role="table"
      aria-label={t("m03ScheduleViewWeek")}
      className="grid"
      style={{ gridTemplateColumns: weekCols.template }}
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
              className="flex min-w-0 flex-col items-center gap-0.5 border-b border-l px-1 py-2"
            >
              <span
                className={cn(
                  "text-[11px] font-medium whitespace-nowrap text-muted-foreground uppercase",
                  isToday && "text-primary",
                )}
              >
                {format.weekday.format(day.date)}
              </span>
              <span
                className={cn(
                  "grid size-7 place-items-center rounded-full text-sm font-semibold tabular-nums",
                  isToday && "bg-primary text-primary-foreground",
                )}
              >
                {day.date.getDate()}
              </span>
              {holiday ? (
                <span
                  title={holiday}
                  className="flex max-w-full items-center gap-1 text-[10px] text-rose-600 dark:text-rose-300"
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
              title={period.range}
              className={cn(
                "flex flex-col items-center gap-0.5 px-1 text-center text-muted-foreground",
                quiet ? "justify-center py-1.5" : "py-2.5",
                !last && "border-b",
              )}
            >
              <Icon aria-hidden className="size-3.5" />
              <span className="text-[11px] font-medium">{t(period.label)}</span>
              <span className="sr-only">{period.range}</span>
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
                    "grid min-w-0 content-start gap-1.5 border-l p-1.5",
                    quiet ? "min-h-9" : "min-h-20",
                    !last && "border-b",
                    holidayOf.has(day.key) && "bg-muted/40",
                  )}
                >
                  {rows.map((item) => (
                    <LessonCard key={item.id} item={item} now={now} />
                  ))}
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );

  // Danh sách theo ngày (Tuần, khung hẹp): ngày có buổi, hôm nay và ngày nghỉ
  // có dòng riêng; các ngày trống liền nhau gộp thành một dòng mờ.
  type AgendaGroup =
    { type: "day"; day: CalendarDay } | { type: "gap"; days: CalendarDay[] };
  const agendaGroups: AgendaGroup[] = [];
  for (const day of days) {
    const own =
      byDay.has(day.key) || day.key === today || holidayOf.has(day.key);
    const previous = agendaGroups[agendaGroups.length - 1];
    if (own) agendaGroups.push({ type: "day", day });
    else if (previous?.type === "gap") previous.days.push(day);
    else agendaGroups.push({ type: "gap", days: [day] });
  }
  const agenda = (
    <ol aria-label={t("m03ScheduleViewWeek")} className="divide-y">
      {agendaGroups.map((group) => {
        if (group.type === "gap") {
          const first = group.days[0]!;
          const last = group.days[group.days.length - 1]!;
          return (
            <li
              key={first.key}
              className="flex items-center gap-1.5 px-3 py-2 text-xs text-muted-foreground sm:px-4"
            >
              <span className="first-letter:uppercase">
                {format.shortDay.format(first.date)}
                {group.days.length > 1
                  ? ` – ${format.shortDay.format(last.date)}`
                  : ""}
              </span>
              <span aria-hidden>·</span>
              {t("m03ScheduleDayLessons", { count: 0 })}
            </li>
          );
        }
        const rows = byDay.get(group.day.key) ?? [];
        return (
          <li key={group.day.key} className="grid gap-2 px-3 py-3 sm:px-4">
            <DayHeading
              label={format.longDay.format(group.day.date)}
              isToday={group.day.key === today}
              holiday={holidayOf.get(group.day.key)}
              count={rows.length}
            />
            {rows.length ? (
              <div className="grid gap-2">
                {rows.map((item) => (
                  <LessonCard key={item.id} item={item} now={now} row />
                ))}
              </div>
            ) : null}
          </li>
        );
      })}
    </ol>
  );

  const weekdayHeader = (columns?: string) => (
    <div
      aria-hidden
      className={cn("grid border-b", !columns && "grid-cols-7")}
      style={columns ? { gridTemplateColumns: columns } : undefined}
    >
      {days.slice(0, 7).map((day) => (
        <span
          key={day.key}
          className="truncate px-1 py-2 text-center text-[11px] font-medium text-muted-foreground uppercase"
        >
          {format.weekday.format(day.date)}
        </span>
      ))}
    </div>
  );

  const monthGrid = (
    <div
      role="group"
      aria-label={t("m03ScheduleViewMonth")}
      className="grid"
      style={{ gridTemplateColumns: monthCols.template }}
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
              "flex min-h-24 min-w-0 flex-col gap-0.5 border-b border-l p-1 [&:nth-child(7n+1)]:border-l-0",
              holiday && "bg-muted/40",
              isSelected && "ring-2 ring-primary/40 ring-inset",
            )}
          >
            <div className="flex min-w-0 items-center gap-1">
              <button
                type="button"
                aria-label={dayLabel(day)}
                onClick={() => calendar.select(day.key)}
                className={cn(
                  "grid size-6 shrink-0 place-items-center rounded-full text-xs font-semibold tabular-nums outline-none transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50",
                  !day.inPeriod && "font-normal text-muted-foreground/70",
                  isToday &&
                    "bg-primary text-primary-foreground hover:bg-primary/90",
                )}
              >
                {day.date.getDate()}
              </button>
              {holiday ? (
                <span
                  title={holiday}
                  className="flex min-w-0 items-center gap-1 text-[10px] text-rose-600 dark:text-rose-300"
                >
                  <CalendarOff aria-hidden className="size-3 shrink-0" />
                  <span className="truncate">{holiday}</span>
                </span>
              ) : null}
            </div>
            <div className={cn("grid gap-0.5", !day.inPeriod && "opacity-60")}>
              {shown.map((item) => (
                <LessonChip key={item.id} item={item} now={now} />
              ))}
            </div>
            {rows.length > shown.length ? (
              <button
                type="button"
                onClick={() => calendar.select(day.key)}
                className="self-start rounded px-1 text-[11px] font-medium text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                {t("m03ScheduleMore", { count: rows.length - shown.length })}
              </button>
            ) : null}
          </div>
        );
      })}
    </div>
  );

  // Lưới tháng thu gọn (khung hẹp): số ngày + chấm màu, bấm để xem ngày.
  const compactMonth = (
    <div className="grid grid-cols-7 gap-0.5 border-b p-1.5">
      {days.map((day) => {
        const rows = byDay.get(day.key) ?? [];
        const isSelected = day.key === selectedKey;
        const isToday = day.key === today;
        return (
          <button
            key={day.key}
            type="button"
            aria-pressed={isSelected}
            aria-label={dayLabel(day)}
            onClick={() => calendar.select(day.key)}
            className={cn(
              "relative flex min-w-0 flex-col items-center gap-1 rounded-lg py-1.5 outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50",
              isSelected
                ? "bg-primary/10 ring-1 ring-primary/40"
                : "hover:bg-muted",
              holidayOf.has(day.key) && !isSelected && "bg-muted/50",
              !day.inPeriod && "opacity-40",
            )}
          >
            <span
              className={cn(
                "grid size-7 place-items-center rounded-full text-sm font-medium tabular-nums",
                isToday && "bg-primary font-semibold text-primary-foreground",
              )}
            >
              {day.date.getDate()}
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
            </span>
            {holidayOf.has(day.key) ? (
              <CalendarOff
                aria-hidden
                className="absolute top-1 right-1 size-2.5 text-rose-500 dark:text-rose-300"
              />
            ) : null}
          </button>
        );
      })}
    </div>
  );

  const dayPanel = items.length ? (
    <section
      aria-label={format.longDay.format(selectedDay.date)}
      className="grid gap-2.5 px-3 py-3 sm:px-4"
      data-day={selectedDay.key}
    >
      <DayHeading
        label={format.longDay.format(selectedDay.date)}
        isToday={selectedKey === today}
        holiday={holidayOf.get(selectedKey)}
        count={(byDay.get(selectedKey) ?? []).length}
      />
      {byDay.get(selectedKey)?.length ? (
        <div
          className={cn(
            "grid gap-2",
            width >= 720 && "grid-cols-2",
            width >= 1100 && "grid-cols-3",
          )}
        >
          {byDay.get(selectedKey)!.map((item) => (
            <LessonCard key={item.id} item={item} now={now} row />
          ))}
        </div>
      ) : (
        <p className="rounded-lg border border-dashed px-4 py-4 text-center text-sm text-muted-foreground">
          {t("m03ScheduleDayEmpty")}
        </p>
      )}
    </section>
  ) : (
    <div className="p-4">{empty}</div>
  );

  const legend = items.length ? (
    <CalendarLegend draft={items.some((item) => item.draft)} />
  ) : null;

  return (
    <div ref={box} className="min-w-0">
      {view === "week" ? (
        wide ? (
          <>
            {weekGrid}
            {items.length ? null : <div className="border-t p-4">{empty}</div>}
          </>
        ) : items.length ? (
          agenda
        ) : (
          <div className="p-4">{empty}</div>
        )
      ) : (
        <>
          {weekdayHeader(wide ? monthCols.template : undefined)}
          {wide ? monthGrid : compactMonth}
          {dayPanel}
        </>
      )}
      {legend}
    </div>
  );
}

/** Tiêu đề một ngày: thứ ngày tháng, Hôm nay, ngày nghỉ, số buổi. */
function DayHeading({
  label,
  isToday,
  holiday,
  count,
}: {
  label: string;
  isToday: boolean;
  holiday?: string;
  count: number;
}) {
  const t = useTranslations();
  return (
    <h3 className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold">
      <span className={cn("first-letter:uppercase", isToday && "text-primary")}>
        {label}
      </span>
      {isToday ? (
        <span className="rounded-full bg-accent px-2 py-0.5 text-[11px] font-medium text-accent-foreground">
          {t("m03ScheduleToday")}
        </span>
      ) : null}
      {holiday ? (
        <span className="inline-flex min-w-0 items-center gap-1 text-xs font-normal text-rose-600 dark:text-rose-300">
          <CalendarOff aria-hidden className="size-3 shrink-0" />
          {t("m03ScheduleHolidayTag", { name: holiday })}
        </span>
      ) : null}
      <span className="ml-auto text-xs font-normal text-muted-foreground">
        {t("m03ScheduleDayLessons", { count })}
      </span>
    </h3>
  );
}

/** Dòng nhãn phụ: cảnh báo (hổ phách) rồi trạng thái/loại buổi (chữ mờ). */
function LessonMeta({ item }: { item: CalendarItem }) {
  const tags = item.tags ?? [];
  const warnings = item.warnings ?? [];
  if (!tags.length && !warnings.length) return null;
  return (
    <p className="flex flex-wrap items-center gap-x-1 gap-y-0.5 text-[11px] leading-4 text-muted-foreground">
      {warnings.map((warning) => (
        <span
          key={warning.text}
          title={warning.title}
          className="inline-flex min-w-0 items-center gap-1 text-amber-700 dark:text-amber-300"
        >
          <AlertTriangle aria-hidden className="size-3 shrink-0" />
          {warning.text}
          {warning.title ? (
            <span className="sr-only">{` (${warning.title})`}</span>
          ) : null}
        </span>
      ))}
      {tags.map((tag, index) => (
        <span key={tag} className="inline-flex gap-1 whitespace-nowrap">
          {index > 0 || warnings.length ? <span aria-hidden>·</span> : null}
          {tag}
        </span>
      ))}
    </p>
  );
}

/**
 * Thẻ buổi: nền trung tính, vạch mảnh bên trái theo loại buổi.
 * - Mặc định (ô lưới tuần): giờ + biểu tượng hình thức, tên lớp, dòng phụ.
 * - `row` (danh sách ngày): cột giờ bên trái, nội dung bên phải.
 */
function LessonCard({
  item,
  now,
  row = false,
}: {
  item: CalendarItem;
  now: number;
  row?: boolean;
}) {
  const t = useTranslations();
  const start = new Date(item.startsAt).getTime();
  const end = new Date(item.endsAt).getTime();
  const live = !item.cancelled && now >= start && now < end;
  const past = now >= end;
  const style = CATEGORY_STYLE[lessonCategory(item)];
  const ModeIcon = item.mode === "ONLINE" ? Video : MapPin;
  const showPlace = item.showPlace ?? item.mode === "IN_PERSON";
  const strike =
    item.cancelled && "line-through decoration-muted-foreground/60";
  const liveBadge = live ? (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-primary px-1.5 py-0.5 text-[10px] leading-none font-semibold whitespace-nowrap text-primary-foreground uppercase">
      <span
        aria-hidden
        className="size-1.5 animate-pulse rounded-full bg-current"
      />
      {t("m03ScheduleLive")}
    </span>
  ) : null;
  const time = timeParts(item);

  const body = row ? (
    <div className="flex gap-3">
      <div className="w-11 shrink-0 leading-tight tabular-nums">
        <div className={cn("text-sm font-semibold", strike)}>{time.start}</div>
        <div className="text-xs text-muted-foreground">{time.end}</div>
      </div>
      <div className="grid min-w-0 flex-1 gap-0.5">
        <div className="flex items-start gap-2">
          <p
            className={cn(
              "min-w-0 flex-1 text-sm leading-snug font-medium break-words",
              strike,
            )}
          >
            {item.title}
          </p>
          {liveBadge}
        </div>
        <p className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
          <ModeIcon aria-hidden className="size-3 shrink-0" />
          <span className="truncate">
            {[item.subtitle, showPlace ? item.place : ""]
              .filter(Boolean)
              .join(" · ") || item.place}
          </span>
        </p>
        <LessonMeta item={item} />
      </div>
    </div>
  ) : (
    <>
      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
        <span
          className={cn(
            "text-[13px] font-semibold whitespace-nowrap tabular-nums",
            strike,
          )}
        >
          {item.timeLabel}
        </span>
        <ModeIcon
          aria-hidden
          className="size-3 shrink-0 text-muted-foreground"
        />
        {liveBadge}
      </div>
      <p className={cn("text-xs leading-snug font-medium break-words", strike)}>
        {item.title}
      </p>
      {item.subtitle ? (
        <p className="truncate text-[11px] leading-4 text-muted-foreground">
          {item.subtitle}
        </p>
      ) : null}
      {showPlace ? (
        <p
          title={item.place}
          className="truncate text-[11px] leading-4 text-muted-foreground"
        >
          {item.place}
        </p>
      ) : null}
      <LessonMeta item={item} />
    </>
  );
  const inner = cn("grid min-w-0 text-left", row ? "gap-1" : "gap-0.5");
  return (
    <div
      className={cn(
        "grid min-w-0 gap-2 rounded-lg border border-l-[3px] bg-card transition-colors",
        row ? "px-3 py-2.5" : "px-2 py-1.5",
        style.bar,
        item.draft && "border-dashed",
        (item.cancelled || past) && !live && "opacity-60",
        live && "ring-2 ring-primary/50",
        (item.href || item.onSelect) && "hover:bg-muted/60",
      )}
    >
      <span className="sr-only">{t(style.label)}</span>
      {item.onSelect ? (
        <button
          type="button"
          onClick={item.onSelect}
          className={cn(
            inner,
            "rounded-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
          )}
        >
          {body}
        </button>
      ) : item.href ? (
        <Link
          href={item.href}
          prefetch={false}
          className={cn(
            inner,
            "rounded-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
          )}
        >
          {body}
        </Link>
      ) : (
        <div className={inner}>{body}</div>
      )}
      {item.action ? (
        <div className={cn(!row && "grid *:w-full")}>{item.action}</div>
      ) : null}
    </div>
  );
}

/** Thẻ gọn trong ô lịch tháng: chấm màu + giờ bắt đầu + tên lớp. */
function LessonChip({ item, now }: { item: CalendarItem; now: number }) {
  const t = useTranslations();
  const style = CATEGORY_STYLE[lessonCategory(item)];
  const past = now >= new Date(item.endsAt).getTime();
  const className = cn(
    "flex w-full min-w-0 items-center gap-1 rounded px-1 py-0.5 text-left text-xs outline-none transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50",
    item.draft &&
      "outline-1 -outline-offset-1 outline-muted-foreground/40 outline-dashed",
    (past || item.cancelled) && "text-muted-foreground",
    item.cancelled && "line-through decoration-muted-foreground/60",
  );
  const content = (
    <>
      <span
        aria-hidden
        className={cn("size-1.5 shrink-0 rounded-full", style.dot)}
      />
      <span className="shrink-0 font-medium tabular-nums">
        {timeParts(item).start}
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
      <Link
        href={item.href}
        prefetch={false}
        title={title}
        className={className}
      >
        {content}
      </Link>
    );
  return (
    <span title={title} className={className}>
      {content}
    </span>
  );
}

/** Chú thích màu dưới lịch: một dòng chữ nhỏ, vạch màu mảnh. */
function CalendarLegend({ draft }: { draft: boolean }) {
  const t = useTranslations();
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t px-3 py-2.5 text-[11px] text-muted-foreground sm:px-4">
      <span className="font-medium">{t("m03ScheduleLegend")}</span>
      {CATEGORIES.map((category) => {
        const style = CATEGORY_STYLE[category];
        return (
          <span key={category} className="inline-flex items-center gap-1.5">
            <span
              aria-hidden
              className={cn("h-3 w-[3px] shrink-0 rounded-full", style.dot)}
            />
            {t(style.label)}
          </span>
        );
      })}
      <span className="inline-flex items-center gap-1.5">
        <CalendarOff
          aria-hidden
          className="size-3 shrink-0 text-rose-500 dark:text-rose-300"
        />
        {t("m03ScheduleLegendHoliday")}
      </span>
      {draft ? (
        <span className="inline-flex items-center gap-1.5">
          <span
            aria-hidden
            className="size-3 shrink-0 rounded-[3px] border border-dashed border-muted-foreground/60"
          />
          {t("m03ScheduleLegendDraft")}
        </span>
      ) : null}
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
