"use client";

import { useLocale, useTranslations } from "next-intl";
import { HardDrive, TriangleAlert } from "lucide-react";
import { Button } from "@qllh/ui/components/button";
import { cn } from "@qllh/ui/lib/utils";
import { formatBytes, formatPercent, toNumber } from "@/lib/format";

type Bytes = bigint | number | string;

export type QuotaMeterProps = {
  /** Byte đã dùng (`readyBytes`, thiết kế 8.5). */
  usedBytes: Bytes;
  /** Byte đang giữ cho tệp đang tải (`reservedBytes`). */
  reservedBytes: Bytes;
  /** Tổng dung lượng của workspace. */
  limitBytes: Bytes;
  /** Phần bài nộp và tệp chữa nằm trong `usedBytes` (M05); 0/bỏ trống thì ẩn. */
  submissionBytes?: Bytes;
  /** Nút "Xem tệp lớn nhất" trong banner cảnh báo (bỏ trống thì không hiện nút). */
  onShowLargest?: () => void;
  /** `compact`: một dòng gọn cho đầu trang Kho tài liệu. */
  variant?: "full" | "compact";
  className?: string;
};

/** Ngưỡng cảnh báo WS-012 tính trên phần đã dùng. */
export function quotaLevel(ratio: number): 0 | 80 | 90 | 100 {
  if (ratio >= 1) return 100;
  if (ratio >= 0.9) return 90;
  if (ratio >= 0.8) return 80;
  return 0;
}

/**
 * Thanh dung lượng: đã dùng / đang giữ / còn trống (STORAGE-043), đơn vị thập
 * phân (1 MB = 1.000.000 byte), kèm banner ở 80/90/100%.
 */
export function QuotaMeter({
  usedBytes,
  reservedBytes,
  limitBytes,
  submissionBytes = 0,
  onShowLargest,
  variant = "full",
  className,
}: QuotaMeterProps) {
  const t = useTranslations();
  const locale = useLocale();
  const used = Math.max(0, toNumber(usedBytes));
  const reserved = Math.max(0, toNumber(reservedBytes));
  const limit = Math.max(0, toNumber(limitBytes));
  const remaining = Math.max(0, limit - used - reserved);
  const usedRatio = limit > 0 ? used / limit : used > 0 ? 1 : 0;
  const reservedRatio = limit > 0 ? reserved / limit : 0;
  const level = quotaLevel(usedRatio);
  const usedWidth = Math.min(100, usedRatio * 100);
  const reservedWidth = Math.min(100 - usedWidth, reservedRatio * 100);
  const percent = formatPercent(Math.min(usedRatio, 9.99), locale);
  const fmt = (value: number) => formatBytes(value, locale);

  const submissions = Math.max(0, toNumber(submissionBytes));
  const submissionNote =
    submissions > 0 ? (
      <p className="text-xs text-muted-foreground tabular-nums">
        {t("m05QuotaSubmissions", { size: fmt(submissions) })}
      </p>
    ) : null;

  const bar = (
    <div
      role="meter"
      aria-label={t("m04QuotaTitle")}
      aria-valuemin={0}
      aria-valuemax={limit}
      aria-valuenow={Math.min(used, limit)}
      aria-valuetext={t("m04QuotaSummary", {
        used: fmt(used),
        total: fmt(limit),
      })}
      className="flex h-2 w-full overflow-hidden rounded-full bg-muted"
    >
      <span
        className={cn(
          "h-full transition-[width] motion-reduce:transition-none",
          level === 100
            ? "bg-destructive"
            : level >= 80
              ? "bg-amber-500"
              : "bg-primary",
        )}
        style={{ width: `${usedWidth}%` }}
      />
      {reservedWidth > 0 ? (
        <span
          className="h-full bg-primary/35"
          style={{ width: `${reservedWidth}%` }}
        />
      ) : null}
    </div>
  );

  const banner =
    level > 0 ? (
      <div
        role={level === 100 ? "alert" : "status"}
        className={cn(
          "flex flex-wrap items-start gap-x-3 gap-y-2 rounded-lg border px-3 py-2.5 text-sm",
          level === 100
            ? "border-destructive/30 bg-destructive/10 text-destructive"
            : "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-200",
        )}
      >
        <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
        <p className="min-w-0 flex-1 basis-56">
          {level === 100
            ? t("m04QuotaBanner100")
            : level === 90
              ? t("m04QuotaBanner90", { percent })
              : t("m04QuotaBanner80", { percent })}
        </p>
        {onShowLargest ? (
          <Button
            variant="outline"
            size="sm"
            className="min-h-11 bg-background md:min-h-8"
            onClick={onShowLargest}
          >
            {t("m04QuotaShowLargest")}
          </Button>
        ) : null}
      </div>
    ) : null;

  if (variant === "compact")
    return (
      <div className={cn("grid min-w-44 gap-1.5", className)}>
        <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <HardDrive aria-hidden className="size-3.5" />
            {t("m04QuotaTitle")}
          </span>
          <span className="tabular-nums">
            {fmt(used)} / {fmt(limit)}
          </span>
        </div>
        {bar}
        {submissionNote}
        {banner}
      </div>
    );

  const legend: Array<[string, number, string]> = [
    [
      t("m04QuotaUsed"),
      used,
      level === 100
        ? "bg-destructive"
        : level >= 80
          ? "bg-amber-500"
          : "bg-primary",
    ],
    [t("m04QuotaReserved"), reserved, "bg-primary/35"],
    [t("m04QuotaRemaining"), remaining, "bg-muted ring-1 ring-border"],
  ];

  return (
    <section className={cn("grid gap-3", className)}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="inline-flex items-center gap-2 text-sm font-semibold">
          <HardDrive aria-hidden className="size-4 text-muted-foreground" />
          {t("m04QuotaTitle")}
        </h2>
        <p className="text-sm text-muted-foreground tabular-nums">
          {t("m04QuotaSummary", { used: fmt(used), total: fmt(limit) })} ·{" "}
          {percent}
        </p>
      </div>
      {bar}
      <dl className="grid gap-2 text-sm sm:grid-cols-3">
        {legend.map(([label, value, swatch]) => (
          <div key={label} className="flex min-w-0 items-center gap-2">
            <span
              aria-hidden
              className={cn("size-2.5 shrink-0 rounded-full", swatch)}
            />
            <dt
              className="min-w-0 truncate text-muted-foreground"
              title={label}
            >
              {label}
            </dt>
            <dd className="ml-auto font-medium tabular-nums sm:ml-0">
              {fmt(value)}
            </dd>
          </div>
        ))}
      </dl>
      {submissionNote}
      {banner}
    </section>
  );
}
