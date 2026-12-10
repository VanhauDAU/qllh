import Link from "next/link";
import { ChevronRight, CircleCheck, type LucideIcon } from "lucide-react";
import { buttonVariants } from "@qllh/ui/components/button";
import { cn } from "@qllh/ui/lib/utils";
import { Mascot } from "@/features/mascot";
import { zonedDayKey } from "./home-parts";

/**
 * Khối giao diện dùng chung của trang Tổng quan hai cổng (giáo viên, học
 * viên): khung chào đầu trang, lịch hoạt động dạng ô, danh sách "cần xử lý"
 * có nút hành động và lối tắt. Chỉ dùng màu chủ đạo cho điểm nhấn để hợp với
 * màu workspace và cả Sáng/Tối.
 */

const DAY = 86_400_000;

/** Thẻ đầu trang: lời chào, câu tóm tắt hôm nay, nút chính và Pinky. */
export function HomeHero({
  date,
  greeting,
  headline,
  detail,
  actions,
  children,
}: {
  date: string;
  greeting: string;
  headline: string;
  detail?: React.ReactNode;
  actions?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <section
      data-mascot-area=""
      className="overflow-hidden rounded-2xl border bg-linear-to-br from-primary/15 via-primary/5 to-card shadow-xs"
    >
      <div className="flex items-center gap-5 p-5 sm:p-6">
        <div className="min-w-0 flex-1 space-y-1.5">
          <p className="text-sm text-muted-foreground first-letter:uppercase">
            {date}
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-balance sm:text-3xl">
            {greeting}
          </h1>
          <p className="text-base font-medium text-foreground/90">{headline}</p>
          {detail ? (
            <p className="text-sm text-muted-foreground first-letter:uppercase">
              {detail}
            </p>
          ) : null}
          {actions ? (
            <div className="flex flex-wrap gap-2 pt-2">{actions}</div>
          ) : null}
        </div>
        <div className="hidden shrink-0 sm:block">
          <Mascot state="idle" size="lg" interactive />
        </div>
      </div>
      {children ? (
        <div className="px-5 pb-5 sm:px-6 sm:pb-6">{children}</div>
      ) : null}
    </section>
  );
}

/** Nhãn trạng thái nhỏ dùng trong danh sách buổi học. */
export function StatusPill({
  tone,
  children,
}: {
  tone: "primary" | "done" | "warn" | "danger" | "muted";
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-xs font-medium",
        tone === "primary" && "bg-primary text-primary-foreground",
        tone === "done" && "bg-accent text-accent-foreground",
        tone === "warn" &&
          "bg-amber-100 text-amber-900 dark:bg-amber-400/15 dark:text-amber-200",
        tone === "danger" && "bg-destructive/10 text-destructive",
        tone === "muted" && "bg-muted text-muted-foreground",
      )}
    >
      {children}
    </span>
  );
}

/** Thẻ một buổi trong ngày, đặt trong khung chào đầu trang. */
export function TodayLessonCard({
  lessonId,
  time,
  name,
  href,
  hrefLabel,
  sub,
  modeIcon: ModeIcon,
  status,
  action,
  live,
  dimmed,
}: {
  /** Khóa liên kết với đoạn tương ứng trên dòng thời gian. */
  lessonId: string;
  time: string;
  name: string;
  href: string;
  hrefLabel?: string;
  sub: string;
  modeIcon: LucideIcon;
  status?: React.ReactNode;
  action?: React.ReactNode;
  live?: boolean;
  dimmed?: boolean;
}) {
  return (
    <li
      id={`today-${lessonId}`}
      data-lesson={lessonId}
      className={cn(
        "flex min-w-0 scroll-mt-24 flex-col gap-2 rounded-xl border bg-card/85 p-3 shadow-xs backdrop-blur-sm transition-all target:border-primary/60 target:ring-2 target:ring-primary/30 data-[active=true]:-translate-y-0.5 data-[active=true]:border-primary/60 data-[active=true]:shadow-md",
        live && "border-primary/50 ring-1 ring-primary/30",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span
          className={cn(
            "text-sm font-semibold tabular-nums",
            dimmed && "text-muted-foreground",
          )}
        >
          {time}
        </span>
        {status}
      </div>
      <div className="min-w-0">
        <Link
          href={href}
          aria-label={hrefLabel}
          className="block truncate font-medium hover:underline"
        >
          {name}
        </Link>
        <p className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
          <ModeIcon aria-hidden className="size-3.5 shrink-0" />
          <span className="truncate">{sub}</span>
        </p>
      </div>
      {action ? <div className="mt-auto">{action}</div> : null}
    </li>
  );
}

/** Ô ngày bên trái mỗi dòng lịch: thứ ở trên, ngày/tháng đậm ở dưới. */
export function DateCell({ day, weekday }: { day: string; weekday: string }) {
  return (
    <div className="grid w-14 shrink-0 justify-items-center rounded-lg border bg-muted/40 px-1 py-1 leading-tight">
      <span className="text-[11px] whitespace-nowrap text-muted-foreground first-letter:uppercase">
        {weekday}
      </span>
      <span className="text-sm font-semibold whitespace-nowrap tabular-nums">
        {day}
      </span>
    </div>
  );
}

export type AttentionItem = {
  key: string;
  icon: LucideIcon;
  label: string;
  detail?: string;
  href: string;
  /** Nhãn nút hành động; không có thì chỉ hiện mũi tên. */
  action?: string;
  urgent?: boolean;
};

/** "Cần bạn xử lý": mỗi dòng một việc đang chờ, có nút đi thẳng tới chỗ làm. */
export function AttentionPanel({
  title,
  items,
  emptyTitle,
  emptyHint,
}: {
  title: string;
  items: AttentionItem[];
  emptyTitle: string;
  emptyHint: string;
}) {
  return (
    <section className="overflow-hidden rounded-xl border bg-card text-card-foreground shadow-xs">
      <div className="flex items-center gap-2 border-b px-4 py-3">
        <h2 className="text-base font-semibold">{title}</h2>
        {items.length ? (
          <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary tabular-nums">
            {items.length}
          </span>
        ) : null}
      </div>
      {items.length ? (
        <ul className="divide-y">
          {items.map((item) => (
            <li key={item.key} className="flex items-start gap-3 px-4 py-3">
              <span
                className={cn(
                  "grid size-8 shrink-0 place-items-center rounded-lg",
                  item.urgent
                    ? "bg-amber-100 text-amber-900 dark:bg-amber-400/15 dark:text-amber-200"
                    : "bg-accent text-accent-foreground",
                )}
              >
                <item.icon aria-hidden className="size-4" />
              </span>
              <div className="min-w-0 flex-1 text-sm">
                <p className="font-medium">{item.label}</p>
                {item.detail ? (
                  <p className="text-xs text-muted-foreground">{item.detail}</p>
                ) : null}
              </div>
              <Link
                href={item.href}
                className={cn(
                  buttonVariants({
                    size: "sm",
                    variant: item.urgent ? "default" : "secondary",
                  }),
                  "shrink-0",
                  !item.action && "px-2",
                )}
                aria-label={item.action ? undefined : item.label}
              >
                {item.action ?? <ChevronRight aria-hidden />}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <div className="flex items-center gap-3 px-4 py-5 text-sm">
          <CircleCheck aria-hidden className="size-8 shrink-0 text-primary" />
          <div>
            <p className="font-medium">{emptyTitle}</p>
            <p className="text-muted-foreground">{emptyHint}</p>
          </div>
        </div>
      )}
    </section>
  );
}

/** "Bạn muốn làm gì?": lưới lối tắt tới các việc hay làm. */
export function QuickActions({
  title,
  items,
}: {
  title: string;
  items: { href: string; icon: LucideIcon; label: string }[];
}) {
  return (
    <section className="overflow-hidden rounded-xl border bg-card text-card-foreground shadow-xs">
      <h2 className="border-b px-4 py-3 text-base font-semibold">{title}</h2>
      <ul className="grid grid-cols-2 gap-2 p-3">
        {items.map((item) => (
          <li key={item.href}>
            <Link
              href={item.href}
              className="flex h-full min-h-11 items-center gap-2.5 rounded-lg border bg-background px-3 py-2.5 text-sm font-medium transition-colors outline-none hover:border-primary/40 hover:bg-accent/50 focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <item.icon aria-hidden className="size-4 shrink-0 text-primary" />
              <span className="min-w-0 leading-tight">{item.label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const LEVEL_CLASS = [
  "bg-muted",
  "bg-primary/25",
  "bg-primary/45",
  "bg-primary/70",
  "bg-primary",
];

/**
 * Lịch hoạt động dạng ô (mỗi cột một tuần, mỗi hàng một thứ, Thứ Hai đầu
 * tuần): ô càng đậm là ngày càng nhiều buổi. Ô giãn theo bề rộng khung để
 * khối luôn cân đối; mỗi ô có chú thích khi rê chuột.
 */
export function ActivityHeatmap({
  counts,
  today,
  weeks,
  locale,
  timeZone,
  label,
  cellLabel,
  monthLabel,
  legendLess,
  legendMore,
  summary,
}: {
  /** Số buổi theo khóa ngày `YYYY-MM-DD` (múi giờ người xem). */
  counts: Map<string, number>;
  /** Nửa đêm hôm nay theo múi giờ người xem. */
  today: Date;
  weeks: number;
  locale: string;
  timeZone: string;
  /** Mô tả cho trình đọc màn hình. */
  label: string;
  cellLabel: (date: string, count: number) => string;
  /** Tên tháng ngắn từ số tháng 1–12, ví dụ "T12". */
  monthLabel: (month: number) => string;
  legendLess: string;
  legendMore: string;
  summary?: React.ReactNode;
}) {
  // Lấy giữa trưa để không lệch ngày khi đổi giờ mùa hè.
  const noon = (offset: number) =>
    new Date(today.getTime() + offset * DAY + 12 * 3_600_000);
  const weekdayIndex = Math.max(
    0,
    WEEKDAYS.indexOf(
      new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short" }).format(
        noon(0),
      ),
    ),
  );
  const firstOffset = -(weeks - 1) * 7 - weekdayIndex;
  const fullDate = new Intl.DateTimeFormat(locale, {
    timeZone,
    weekday: "long",
    day: "numeric",
    month: "numeric",
    year: "numeric",
  });
  const monthNumber = new Intl.DateTimeFormat("en-US", {
    timeZone,
    month: "numeric",
  });
  const weekdayName = new Intl.DateTimeFormat(locale, {
    timeZone,
    weekday: "short",
  });

  const columns = Array.from({ length: weeks }, (_, week) =>
    Array.from({ length: 7 }, (_, day) => {
      const offset = firstOffset + week * 7 + day;
      const date = noon(offset);
      const count = counts.get(zonedDayKey(date, timeZone)) ?? 0;
      return { offset, date, count };
    }),
  );
  // Nhãn tháng đặt ở cột tuần mà tháng đổi; bỏ nhãn đầu nếu quá sát nhãn kế.
  const monthOf = (date: Date) => Number(monthNumber.format(date));
  const changes = columns
    .map((cells, index) => ({ index, month: monthOf(cells[0]!.date) }))
    .filter(
      (item, position, list) =>
        position === 0 || item.month !== list[position - 1]!.month,
    );
  if (changes.length > 1 && changes[1]!.index < 3) changes.shift();
  const months = columns.map(
    (_, index) => changes.find((item) => item.index === index)?.month ?? null,
  );

  return (
    <div className="grid gap-3">
      <div
        role="img"
        aria-label={label}
        className="grid gap-1"
        style={{
          gridTemplateColumns: `auto repeat(${weeks}, minmax(0, 1fr))`,
        }}
      >
        <span />
        {months.map((month, index) => (
          <span
            key={index}
            aria-hidden
            className="overflow-visible text-[11px] leading-4 whitespace-nowrap text-muted-foreground first-letter:uppercase"
          >
            {month === null ? "" : monthLabel(month)}
          </span>
        ))}
        {Array.from({ length: 7 }, (_, day) => (
          <div key={day} className="contents">
            <span
              aria-hidden
              className="pr-1.5 text-[11px] leading-none text-muted-foreground"
              style={{ alignSelf: "center" }}
            >
              {day % 2 === 0 ? weekdayName.format(columns[0]![day]!.date) : ""}
            </span>
            {columns.map((cells, week) => {
              const cell = cells[day]!;
              const future = cell.offset > 0;
              return (
                <span
                  key={week}
                  title={
                    future
                      ? undefined
                      : cellLabel(fullDate.format(cell.date), cell.count)
                  }
                  className={cn(
                    "aspect-square rounded-[4px]",
                    future
                      ? "border border-dashed border-border"
                      : LEVEL_CLASS[Math.min(cell.count, 4)],
                    cell.offset === 0 &&
                      "ring-2 ring-primary ring-offset-1 ring-offset-card",
                  )}
                />
              );
            })}
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>{summary}</span>
        <span className="flex items-center gap-1" aria-hidden>
          {legendLess}
          {LEVEL_CLASS.map((tone) => (
            <span key={tone} className={cn("size-3 rounded-[3px]", tone)} />
          ))}
          {legendMore}
        </span>
      </div>
    </div>
  );
}
