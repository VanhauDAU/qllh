"use client";

import { useTranslations } from "next-intl";
import { AlertCircle, ChevronRight, RotateCcw, Search } from "lucide-react";
import { Button } from "@qllh/ui/components/button";
import { Input } from "@qllh/ui/components/input";
import { Skeleton } from "@qllh/ui/components/skeleton";
import { cn } from "@qllh/ui/lib/utils";
import type { ViewMode } from "./view-mode";

/** Ô tìm kiếm có biểu tượng; gửi khi nhấn Enter. */
export function SearchField({
  value,
  onChange,
  onSubmit,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  className?: string;
}) {
  const t = useTranslations();
  return (
    <form
      role="search"
      className={cn("relative min-w-48 flex-1", className)}
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <Search
        aria-hidden
        className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
      />
      <Input
        type="search"
        aria-label={t("m02ClassroomsSearchPlaceholder")}
        placeholder={t("m02ClassroomsSearchPlaceholder")}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="pl-8"
      />
    </form>
  );
}

export function ListSkeleton({
  mode,
  label,
}: {
  mode: ViewMode;
  label: string;
}) {
  return (
    <div aria-busy="true" aria-live="polite">
      <span className="sr-only">{label}</span>
      {mode === "grid" ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }, (_, index) => (
            <div
              key={index}
              className="overflow-hidden rounded-xl border bg-card"
            >
              <Skeleton className="h-20 rounded-none" />
              <div className="space-y-3 p-4">
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="h-3 w-full" />
                <Skeleton className="h-3 w-1/2" />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="divide-y rounded-xl border bg-card">
          {Array.from({ length: 5 }, (_, index) => (
            <div key={index} className="flex items-center gap-4 p-4">
              <Skeleton className="size-9 rounded-lg" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-1/3" />
                <Skeleton className="h-3 w-1/4" />
              </div>
              <Skeleton className="h-5 w-20" />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function LoadError({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  const t = useTranslations();
  return (
    <div
      role="alert"
      className="flex flex-col items-center gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-8 text-center"
    >
      <AlertCircle aria-hidden className="size-6 text-destructive" />
      <p className="text-sm">{message}</p>
      <Button variant="outline" onClick={onRetry}>
        <RotateCcw aria-hidden />
        {t("m02ClassroomsRetry")}
      </Button>
    </div>
  );
}

/** Phân trang theo con trỏ: chỉ có "trang tiếp" và "về trang đầu". */
export function CursorPager({
  hasPrevious,
  nextCursor,
  onFirst,
  onNext,
}: {
  hasPrevious: boolean;
  nextCursor: string | null;
  onFirst: () => void;
  onNext: (cursor: string) => void;
}) {
  const t = useTranslations();
  if (!hasPrevious && !nextCursor) return null;
  return (
    <div className="mt-4 flex justify-end gap-2">
      {hasPrevious && (
        <Button variant="ghost" onClick={onFirst}>
          {t("m02ClassroomsFirstPage")}
        </Button>
      )}
      {nextCursor && (
        <Button variant="outline" onClick={() => onNext(nextCursor)}>
          {t("m02ClassroomsNext")}
          <ChevronRight aria-hidden />
        </Button>
      )}
    </div>
  );
}
