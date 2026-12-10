import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { cn } from "@qllh/ui/lib/utils";

/**
 * Phần dùng chung của trang Tổng quan các cổng (giáo viên, học viên): mốc giờ
 * theo múi giờ người xem và ô số liệu bấm được.
 */

/** Nửa đêm (theo múi giờ người xem) của ngày chứa `date`. */
export function startOfZonedDay(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
    hourCycle: "h23",
  }).formatToParts(date);
  const part = (type: string) =>
    Number(parts.find((item) => item.type === type)?.value ?? 0);
  const elapsed =
    (part("hour") * 3600 + part("minute") * 60 + part("second")) * 1000 +
    date.getMilliseconds();
  return new Date(date.getTime() - elapsed);
}

/** Khóa ngày `YYYY-MM-DD` theo múi giờ người xem. */
export function zonedDayKey(date: Date, timeZone: string) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function zonedHour(date: Date, timeZone: string) {
  return Number(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      hour: "numeric",
      hourCycle: "h23",
    }).format(date),
  );
}

/** Ô số liệu nhỏ gọn, bấm được; `ratio` vẽ thanh tiến độ (≥ 80% tô đỏ). */
export function Kpi({
  href,
  icon: Icon,
  label,
  value,
  detail,
  ratio,
}: {
  href: string;
  icon: LucideIcon;
  label: string;
  value: string | number;
  detail?: string;
  ratio?: number;
}) {
  return (
    <Link
      href={href}
      className="group grid gap-1 rounded-xl border bg-card p-3 shadow-xs transition-colors outline-none hover:border-primary/40 focus-visible:ring-3 focus-visible:ring-ring/50 sm:p-4"
    >
      <span className="flex items-center gap-2 text-xs text-muted-foreground sm:text-sm">
        <Icon aria-hidden className="size-4 shrink-0 text-primary" />
        <span className="truncate">{label}</span>
      </span>
      <span className="truncate text-xl font-semibold tabular-nums sm:text-2xl">
        {value}
      </span>
      <span className="min-h-4 truncate text-xs text-muted-foreground">
        {detail}
      </span>
      {ratio !== undefined ? (
        <span
          aria-hidden
          className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted"
        >
          <span
            className={cn(
              "block h-full rounded-full",
              ratio >= 0.8 ? "bg-destructive" : "bg-primary",
            )}
            style={{ width: `${Math.min(100, Math.max(2, ratio * 100))}%` }}
          />
        </span>
      ) : null}
    </Link>
  );
}
