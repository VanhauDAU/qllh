"use client";

import { useTranslations } from "next-intl";
import { TriangleAlert } from "lucide-react";
import { cn } from "@qllh/ui/lib/utils";
import { BlobAvatar } from "@/components/blob-avatar";

export type AttendanceSummary = {
  recorded: number;
  rate: number | null;
  counts: Record<
    "PRESENT" | "LATE" | "EXCUSED_ABSENCE" | "UNEXCUSED_ABSENCE",
    number
  >;
  warning: boolean;
};

/** Ảnh đại diện mặc định: nhân vật động, màu cố định theo tên học viên. */
export function StudentAvatar({
  name,
  size = "md",
  className,
}: {
  name: string;
  size?: "md" | "lg";
  className?: string;
}) {
  return (
    <BlobAvatar
      seed={name}
      className={cn(size === "lg" ? "size-16 sm:size-20" : "size-9", className)}
    />
  );
}

/** Phần trăm gọn: 87,5 → "87,5%", 100 → "100%" (theo locale đang dùng). */
export function percentText(locale: string, rate: number) {
  return new Intl.NumberFormat(locale, {
    style: "percent",
    maximumFractionDigits: 1,
  }).format(rate / 100);
}

/**
 * Thanh chuyên cần một dòng: tỷ lệ, thanh nhỏ và số buổi. Cảnh báo (ngưỡng
 * Admin) tô màu hổ phách kèm biểu tượng; chưa có buổi nào thì ghi rõ.
 */
export function AttendanceMeter({
  summary,
  locale,
  compact = false,
}: {
  summary: AttendanceSummary | null;
  locale: string;
  compact?: boolean;
}) {
  const t = useTranslations();
  if (!summary || summary.rate === null)
    return (
      <span className="text-sm text-muted-foreground">
        {t("m03StudentsNoAttendance")}
      </span>
    );
  const label = t("m03StudentsAttendanceValue", {
    rate: percentText(locale, summary.rate),
    count: summary.recorded,
  });
  return (
    <span
      className={cn("inline-flex items-center gap-2", compact && "gap-1.5")}
      title={summary.warning ? t("m03StudentsAttendanceWarning") : label}
    >
      {summary.warning ? (
        <TriangleAlert
          aria-label={t("m03StudentsAttendanceWarning")}
          className="size-4 shrink-0 text-amber-600 dark:text-amber-400"
        />
      ) : null}
      <span
        className={cn(
          "text-sm font-medium tabular-nums",
          summary.warning && "text-amber-700 dark:text-amber-300",
        )}
      >
        {percentText(locale, summary.rate)}
      </span>
      {compact ? null : (
        <>
          <span
            aria-hidden
            className="hidden h-1.5 w-14 overflow-hidden rounded-full bg-muted lg:block"
          >
            <span
              className={cn(
                "block h-full rounded-full",
                summary.warning ? "bg-amber-500" : "bg-primary",
              )}
              style={{ width: `${Math.min(100, summary.rate)}%` }}
            />
          </span>
          <span className="text-xs text-muted-foreground tabular-nums">
            {t("m03StudentsLessonsCount", { count: summary.recorded })}
          </span>
        </>
      )}
      <span className="sr-only">{label}</span>
    </span>
  );
}
