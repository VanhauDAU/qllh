"use client";

import { useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { cn } from "@qllh/ui/lib/utils";

const HOUR = 3_600_000;
/** Chấm "bây giờ" tự dời theo giờ thật mỗi lần này. */
const TICK = 30_000;

export type TimelineLesson = {
  id: string;
  /** ISO, giờ bắt đầu/kết thúc. */
  start: string;
  end: string;
  status: string;
  /** Chú thích khi rê chuột, ví dụ "15:35–17:05 · HSK1". */
  label: string;
};

type State = "done" | "live" | "upcoming" | "cancelled";

function stateOf(item: TimelineLesson, now: number): State {
  if (item.status === "CANCELLED") return "cancelled";
  if (item.status === "COMPLETED" || now >= Date.parse(item.end)) return "done";
  return now >= Date.parse(item.start) ? "live" : "upcoming";
}

/**
 * Các thẻ buổi học hôm nay (children) + dòng thời gian mảnh bên dưới. Mỗi
 * buổi là một đoạn trên đường kẻ, bấm được để tới thẻ; rê chuột vào đoạn hay
 * vào thẻ thì cả hai cùng sáng. Chấm giờ hiện tại nhấp nháy và tự dời theo
 * giờ thật. Thẻ đánh dấu bằng `data-lesson={id}`.
 */
export function TodayTimeline({
  children,
  lessons,
  dayStart,
  initialNow,
  timeZone,
}: {
  children: React.ReactNode;
  lessons: TimelineLesson[];
  /** ISO nửa đêm hôm nay theo múi giờ người xem. */
  dayStart: string;
  /** ISO giờ máy chủ lúc dựng trang (tránh lệch khi hydrate). */
  initialNow: string;
  timeZone: string;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const root = useRef<HTMLDivElement>(null);
  const [now, setNow] = useState(() => Date.parse(initialNow));
  const [active, setActive] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), TICK);
    return () => window.clearInterval(timer);
  }, []);

  // Đồng bộ trạng thái sáng lên thẻ (thẻ là phần tử máy chủ dựng sẵn).
  useEffect(() => {
    root.current
      ?.querySelectorAll<HTMLElement>("[data-lesson]")
      .forEach((el) => {
        if (el.dataset.lesson === active) el.dataset.active = "true";
        else delete el.dataset.active;
      });
  }, [active]);

  const pick = (event: React.SyntheticEvent) => {
    const target = (event.target as Element).closest<HTMLElement>(
      "[data-lesson]",
    );
    setActive(target?.dataset.lesson ?? null);
  };

  const start = Date.parse(dayStart);
  const hourOf = (ms: number) => (ms - start) / HOUR;
  const nowHour = hourOf(now);
  const points = [
    nowHour,
    ...lessons.flatMap((item) => [
      hourOf(Date.parse(item.start)),
      hourOf(Date.parse(item.end)),
    ]),
  ];
  const from = Math.max(0, Math.floor(Math.min(...points)) - 1);
  const to = Math.min(24, Math.ceil(Math.max(...points)) + 1);
  const span = Math.max(1, to - from);
  const step = span <= 8 ? 1 : span <= 14 ? 2 : 3;
  const at = (hour: number) =>
    ((Math.min(to, Math.max(from, hour)) - from) / span) * 100;
  const ticks: number[] = [];
  for (let hour = Math.ceil(from / step) * step; hour <= to; hour += step)
    ticks.push(hour);
  const nowText = new Intl.DateTimeFormat(locale, {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(now);

  return (
    <div
      ref={root}
      className="grid gap-3"
      onPointerOver={pick}
      onPointerLeave={() => setActive(null)}
      onFocus={pick}
      onBlur={() => setActive(null)}
    >
      {children}
      <div
        className="relative mx-2 h-10"
        role="group"
        aria-label={t("homeTimelineNow", { time: nowText })}
      >
        <span className="absolute inset-x-0 top-4 h-px bg-foreground/15" />
        <span
          className="absolute top-4 left-0 h-px bg-linear-to-r from-primary/5 to-primary/60 transition-[width] duration-1000"
          style={{ width: `${at(nowHour)}%` }}
        />
        {ticks.map((hour) => (
          <span
            key={hour}
            aria-hidden
            className="absolute top-[13px] flex -translate-x-1/2 flex-col items-center gap-1"
            style={{ left: `${at(hour)}%` }}
          >
            <span className="h-[7px] w-px bg-foreground/20" />
            <span className="text-[11px] leading-none text-muted-foreground tabular-nums">
              {`${String(hour).padStart(2, "0")}:00`}
            </span>
          </span>
        ))}
        {lessons.map((item) => {
          const state = stateOf(item, now);
          const left = at(hourOf(Date.parse(item.start)));
          const width = at(hourOf(Date.parse(item.end))) - left;
          const selected = active === item.id;
          return (
            <a
              key={item.id}
              href={`#today-${item.id}`}
              data-lesson={item.id}
              aria-label={item.label}
              className="group absolute top-[8px] h-[17px] min-w-3 outline-none"
              style={{ left: `${left}%`, width: `${width}%` }}
            >
              <span
                className={cn(
                  "absolute inset-x-0 top-1.5 h-[5px] rounded-full transition-all",
                  state === "done" && "bg-primary/45",
                  state === "live" && "bg-primary",
                  state === "upcoming" && "bg-primary/80",
                  state === "cancelled" && "bg-muted-foreground/30",
                  selected && "top-[5px] h-[7px] bg-primary",
                  "group-focus-visible:ring-2 group-focus-visible:ring-ring/50",
                )}
              />
              <span
                className={cn(
                  "pointer-events-none absolute bottom-full left-1/2 mb-1 -translate-x-1/2 rounded-md bg-foreground px-1.5 py-0.5 text-[11px] whitespace-nowrap text-background shadow-sm transition-opacity",
                  selected ? "opacity-100" : "opacity-0",
                )}
              >
                {item.label}
              </span>
            </a>
          );
        })}
        <span
          aria-hidden
          className="pointer-events-none absolute top-0 flex -translate-x-1/2 flex-col items-center transition-[left] duration-1000"
          style={{ left: `${at(nowHour)}%` }}
        >
          <span className="text-[10px] leading-3 font-semibold text-primary tabular-nums">
            {nowText}
          </span>
          <span className="relative mt-[3px] flex size-2.5">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-primary opacity-60 motion-reduce:animate-none" />
            <span className="relative size-2.5 rounded-full border-2 border-background bg-primary shadow-xs" />
          </span>
        </span>
      </div>
    </div>
  );
}
