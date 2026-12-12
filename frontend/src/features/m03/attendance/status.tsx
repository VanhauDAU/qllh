"use client";
import { CircleCheck, Clock3, CircleMinus, CircleX } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@qllh/ui/lib/utils";
export type Mark = "PRESENT" | "LATE" | "EXCUSED_ABSENCE" | "UNEXCUSED_ABSENCE";
export const MARKS: Mark[] = [
  "PRESENT",
  "LATE",
  "EXCUSED_ABSENCE",
  "UNEXCUSED_ABSENCE",
];
export const MARK_STYLE = {
  PRESENT: {
    icon: CircleCheck,
    key: "m03AttendancePresent",
    short: "m03AttendancePresentShort",
    color:
      "border-emerald-500/60 bg-emerald-500/12 text-emerald-800 dark:text-emerald-300",
    solid: "bg-emerald-500",
    text: "text-emerald-700 dark:text-emerald-300",
  },
  LATE: {
    icon: Clock3,
    key: "m03AttendanceLate",
    short: "m03AttendanceLateShort",
    color:
      "border-amber-500/60 bg-amber-500/12 text-amber-800 dark:text-amber-300",
    solid: "bg-amber-500",
    text: "text-amber-700 dark:text-amber-300",
  },
  EXCUSED_ABSENCE: {
    icon: CircleMinus,
    key: "m03AttendanceExcused",
    short: "m03AttendanceExcusedShort",
    color: "border-sky-500/60 bg-sky-500/12 text-sky-800 dark:text-sky-300",
    solid: "bg-sky-500",
    text: "text-sky-700 dark:text-sky-300",
  },
  UNEXCUSED_ABSENCE: {
    icon: CircleX,
    key: "m03AttendanceUnexcused",
    short: "m03AttendanceUnexcusedShort",
    color: "border-rose-500/60 bg-rose-500/12 text-rose-800 dark:text-rose-300",
    solid: "bg-rose-500",
    text: "text-rose-700 dark:text-rose-300",
  },
} as const;
export function StatusBadge({
  status,
  className,
}: {
  status: Mark;
  className?: string;
}) {
  const t = useTranslations();
  const c = MARK_STYLE[status];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium",
        c.color,
        className,
      )}
    >
      <c.icon aria-hidden className="size-3.5" />
      {t(c.key)}
    </span>
  );
}
export function StatusChoice({
  status,
  chosen,
  onClick,
}: {
  status: Mark;
  chosen: boolean;
  onClick: () => void;
}) {
  const t = useTranslations();
  const c = MARK_STYLE[status];
  return (
    <button
      type="button"
      aria-pressed={chosen}
      onClick={onClick}
      className={cn(
        "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border px-3 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
        chosen ? c.color : "bg-background text-muted-foreground hover:bg-muted",
      )}
    >
      <c.icon aria-hidden className="size-4" />
      <span>{t(c.key)}</span>
    </button>
  );
}
/**
 * Bộ chọn 4 trạng thái dạng phân đoạn liền khối: một chạm là chấm xong.
 * Điện thoại: biểu tượng trên, nhãn ngắn dưới; màn rộng: biểu tượng cạnh nhãn.
 */
export function StatusSegment({
  value,
  onChange,
  label,
  className,
  compact = false,
}: {
  value: Mark;
  onChange: (mark: Mark) => unknown;
  label: string;
  className?: string;
  compact?: boolean;
}) {
  const t = useTranslations();
  return (
    <div
      role="radiogroup"
      aria-label={label}
      onKeyDown={(event) => {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        event.preventDefault();
        const step = event.key === "ArrowRight" ? 1 : MARKS.length - 1;
        const target = event.target;
        const focused =
          target instanceof HTMLButtonElement
            ? MARKS.find((mark) => mark === target.dataset.mark)
            : undefined;
        const next =
          MARKS[
            (MARKS.indexOf(compact ? (focused ?? value) : value) + step) %
              MARKS.length
          ]!;
        if (onChange(next) === false && compact) return;
        const group = event.currentTarget;
        requestAnimationFrame(() =>
          group
            .querySelector<HTMLButtonElement>(`[data-mark="${next}"]`)
            ?.focus(),
        );
      }}
      className={cn(
        "grid grid-cols-4 gap-0.5 rounded-xl p-0.5",
        compact ? "bg-muted/60" : "border bg-muted/50",
        className,
      )}
    >
      {MARKS.map((mark, index) => {
        const c = MARK_STYLE[mark];
        const chosen = value === mark;
        return (
          <button
            key={mark}
            type="button"
            role="radio"
            aria-checked={chosen}
            aria-label={t(c.key)}
            title={`${t(c.key)} (${index + 1})`}
            data-mark={mark}
            tabIndex={chosen ? 0 : -1}
            onClick={() => onChange(mark)}
            className={cn(
              "flex flex-col items-center justify-center gap-0.5 rounded-[10px] text-[0.7rem] font-medium motion-safe:transition-colors",
              compact
                ? "min-h-11 min-w-0 text-[11px] leading-tight tracking-tight"
                : "min-h-10 px-2 sm:flex-row sm:gap-1.5 sm:text-xs",
              "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
              chosen
                ? cn("border shadow-xs", c.color)
                : "border border-transparent text-muted-foreground hover:bg-background hover:text-foreground",
            )}
          >
            <c.icon aria-hidden className="size-4 shrink-0" />
            <span className="text-center min-[360px]:whitespace-nowrap">
              {t(c.short)}
            </span>
          </button>
        );
      })}
    </div>
  );
}
const minutes = (value: string) =>
  value === "" ? null : Math.max(0, Math.min(720, Number(value)));
/** Ô nhập số phút (0–720) gọn, dùng cho đi muộn/về sớm. */
export function MinuteField({
  label,
  unit,
  value,
  onChange,
}: {
  label: string;
  unit: string;
  value: number | null;
  onChange: (value: number | null) => void;
}) {
  return (
    <label className="inline-flex items-center gap-2 rounded-lg border bg-background px-2 py-1 text-xs text-muted-foreground">
      {label}
      <input
        type="number"
        inputMode="numeric"
        min={0}
        max={720}
        value={value ?? ""}
        onChange={(event) => onChange(minutes(event.target.value))}
        className="w-12 bg-transparent text-right text-sm text-foreground tabular-nums outline-none"
      />
      {unit}
    </label>
  );
}
