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
const config = {
  PRESENT: {
    icon: CircleCheck,
    key: "m03AttendancePresent",
    color:
      "border-emerald-500/60 bg-emerald-500/12 text-emerald-800 dark:text-emerald-300",
  },
  LATE: {
    icon: Clock3,
    key: "m03AttendanceLate",
    color:
      "border-amber-500/60 bg-amber-500/12 text-amber-800 dark:text-amber-300",
  },
  EXCUSED_ABSENCE: {
    icon: CircleMinus,
    key: "m03AttendanceExcused",
    color: "border-sky-500/60 bg-sky-500/12 text-sky-800 dark:text-sky-300",
  },
  UNEXCUSED_ABSENCE: {
    icon: CircleX,
    key: "m03AttendanceUnexcused",
    color: "border-rose-500/60 bg-rose-500/12 text-rose-800 dark:text-rose-300",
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
  const c = config[status];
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
  const c = config[status];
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
