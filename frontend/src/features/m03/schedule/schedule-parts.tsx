"use client";

import { useId, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { CalendarOff } from "lucide-react";
import { Badge } from "@qllh/ui/components/badge";
import { Button } from "@qllh/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@qllh/ui/components/dialog";
import { toast } from "@qllh/ui/components/sonner";
import { Textarea } from "@qllh/ui/components/textarea";
import { cn } from "@qllh/ui/lib/utils";
import { type ApiResult, useErrorText } from "@/lib/api-client";

export type LessonStatus = "DRAFT" | "SCHEDULED" | "COMPLETED" | "CANCELLED";
export type LessonKind = "REGULAR" | "MAKEUP" | "EXTRA";

/** Buổi học như API giáo viên trả về (đã bỏ cipher, có link đầy đủ). */
export type TeacherLesson = {
  id: string;
  classId: string;
  code: string;
  title: string | null;
  kind: LessonKind;
  status: LessonStatus;
  startsAt: string;
  endsAt: string;
  timezone: string;
  localOrigin: { localDate: string; startLocal: string; endLocal: string };
  mode: "ONLINE" | "IN_PERSON";
  location: string | null;
  meetingUrl: string | null;
  /** Nguồn link: tạo bằng Google Meet hay nhập tay (ADR 0008). */
  meetingProvider?: "MANUAL" | "GOOGLE_MEET";
  meetOwnerEmail?: string | null;
  version: number;
  recurrenceId: string | null;
  isSeriesException: boolean;
  makeupForId: string | null;
  cancelReason: string | null;
  hiddenFromSchedule?: boolean;
  completedAt: string | null;
};

const statusTone: Record<LessonStatus, string> = {
  DRAFT: "bg-muted text-muted-foreground [&>span]:bg-muted-foreground",
  SCHEDULED:
    "bg-sky-100 text-sky-900 dark:bg-sky-400/15 dark:text-sky-200 [&>span]:bg-sky-500",
  COMPLETED: "bg-accent text-accent-foreground [&>span]:bg-primary",
  CANCELLED: "bg-destructive/10 text-destructive [&>span]:bg-destructive",
};

/** Khóa dịch nhãn trạng thái buổi. */
export const LESSON_STATUS_LABEL = {
  DRAFT: "m03LessonDraft",
  SCHEDULED: "m03LessonScheduled",
  COMPLETED: "m03LessonCompleted",
  CANCELLED: "m03LessonCancelled",
} as const;

export function LessonStatusBadge({ status }: { status: LessonStatus }) {
  const t = useTranslations();
  return (
    <Badge
      variant="secondary"
      className={cn(
        "gap-1.5 border-transparent font-medium",
        statusTone[status],
      )}
    >
      <span aria-hidden className="size-1.5 rounded-full" />
      {t(LESSON_STATUS_LABEL[status])}
    </Badge>
  );
}

/** Buổi rơi vào ngày nghỉ (Q08: chỉ cảnh báo, không tự hủy). */
export function HolidayBadge({ name }: { name: string }) {
  const t = useTranslations();
  return (
    <Badge
      variant="outline"
      title={t("m03ScheduleOnHolidayTitle", { name })}
      className="gap-1 border-rose-300 font-normal text-rose-700 dark:border-rose-400/40 dark:text-rose-300"
    >
      <CalendarOff aria-hidden className="size-3" />
      {t("m03ScheduleOnHoliday")}
      <span className="sr-only">{`: ${name}`}</span>
    </Badge>
  );
}

/** Khóa dịch nhãn loại buổi (buổi thường không có nhãn). */
export const LESSON_KIND_LABEL = {
  MAKEUP: "m03ScheduleKindMakeup",
  EXTRA: "m03ScheduleKindExtra",
} as const;

export function LessonKindBadge({ kind }: { kind: LessonKind }) {
  const t = useTranslations();
  if (kind === "REGULAR") return null;
  return (
    <Badge variant="outline" className="font-normal">
      {t(LESSON_KIND_LABEL[kind])}
    </Badge>
  );
}

/**
 * Bộ nhớ đệm `Intl.DateTimeFormat`: tạo formatter tốn hơn nhiều so với gọi
 * `format`, mà một tuần lịch có thể hiển thị hàng trăm mốc giờ.
 */
const formatters = new Map<string, Intl.DateTimeFormat>();
function formatter(locale: string, options: Intl.DateTimeFormatOptions) {
  const key = `${locale}|${JSON.stringify(options)}`;
  let cached = formatters.get(key);
  if (!cached) {
    cached = new Intl.DateTimeFormat(locale, options);
    formatters.set(key, cached);
  }
  return cached;
}

/**
 * Định dạng mốc giờ theo múi giờ của lớp (giờ hiển thị luôn là giờ lớp,
 * không phải giờ máy người xem — mục 8.2). Đối tượng trả về giữ nguyên tham
 * chiếu khi ngôn ngữ không đổi.
 */
export function useLessonTime() {
  const locale = useLocale();
  return useMemo(
    () => ({
      day: (iso: string, timeZone: string) =>
        formatter(locale, {
          weekday: "short",
          day: "2-digit",
          month: "2-digit",
          year: "numeric",
          timeZone,
        }).format(new Date(iso)),
      weekday: (iso: string, timeZone: string) =>
        formatter(locale, { weekday: "long", timeZone }).format(new Date(iso)),
      weekdayShort: (iso: string, timeZone: string) =>
        formatter(locale, { weekday: "short", timeZone }).format(new Date(iso)),
      dayOfMonth: (iso: string, timeZone: string) =>
        formatter(locale, { day: "numeric", timeZone }).format(new Date(iso)),
      time: (iso: string, timeZone: string) =>
        formatter(locale, {
          hour: "2-digit",
          minute: "2-digit",
          hourCycle: "h23",
          timeZone,
        }).format(new Date(iso)),
      localDay: (localDate: string) =>
        formatter(locale, {
          weekday: "short",
          day: "2-digit",
          month: "2-digit",
          year: "numeric",
          timeZone: "UTC",
        }).format(new Date(`${localDate}T00:00:00Z`)),
    }),
    [locale],
  );
}

/** Khóa ngày địa phương (YYYY-MM-DD) của một mốc trong múi giờ cho trước. */
export function localDateKey(iso: string | Date, timeZone: string) {
  const parts = formatter("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone,
  }).formatToParts(new Date(iso));
  const get = (type: string) => parts.find((part) => part.type === type)!.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** Gom danh sách buổi theo ngày địa phương, giữ thứ tự. */
export function groupByDay<T extends { startsAt: string; timezone: string }>(
  rows: T[],
) {
  const groups: Array<{ key: string; first: T; items: T[] }> = [];
  for (const row of rows) {
    const key = localDateKey(row.startsAt, row.timezone);
    const last = groups[groups.length - 1];
    if (last?.key === key) last.items.push(row);
    else groups.push({ key, first: row, items: [row] });
  }
  return groups;
}

/**
 * Hộp thoại xác nhận có ô lý do. Giữ mở khi lỗi; gọi `onDone` khi thành công
 * để màn hình tự tải lại (không dùng router.refresh vì dữ liệu tải phía client).
 */
export function ReasonDialog({
  open,
  onOpenChange,
  title,
  description,
  submitLabel,
  destructive = false,
  reasonRequired = true,
  reasonLabel,
  successText,
  children,
  primaryAction,
  onSubmit,
  onDone,
  finalFocus,
  teaching = false,
  unavailable = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  submitLabel: React.ReactNode;
  destructive?: boolean;
  reasonRequired?: boolean;
  reasonLabel?: React.ReactNode;
  successText: string;
  children?: React.ReactNode;
  /** Việc nên làm hơn: thành nút chính, nút xác nhận lùi xuống nút phụ. */
  primaryAction?: React.ReactNode;
  onSubmit: (reason: string) => Promise<ApiResult>;
  onDone: () => void;
  finalFocus?: () => HTMLElement | null;
  teaching?: boolean;
  unavailable?: boolean;
}) {
  const t = useTranslations();
  const errorText = useErrorText();
  const id = useId();
  const [pending, setPending] = useState(false);
  const [reason, setReason] = useState("");

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || unavailable) return;
    setPending(true);
    const result = await onSubmit(reason.trim());
    setPending(false);
    if (!result.ok) {
      toast.error(errorText(result.code));
      return;
    }
    toast.success(successText);
    setReason("");
    onOpenChange(false);
    onDone();
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(open) => {
        if (!teaching || !pending) onOpenChange(open);
      }}
    >
      <DialogContent
        finalFocus={finalFocus}
        closeLabel={t("modalClose")}
        className={
          teaching
            ? "motion-reduce:animate-none [&_button]:min-h-11"
            : undefined
        }
      >
        <form onSubmit={submit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            {description ? (
              <DialogDescription>{description}</DialogDescription>
            ) : null}
          </DialogHeader>
          {children}
          <div className="grid gap-1.5">
            <label htmlFor={id} className="text-sm font-medium">
              {reasonLabel ?? t("m03ScheduleReason")}
              {reasonRequired ? null : (
                <span className="font-normal text-muted-foreground">
                  {" "}
                  ({t("m03ScheduleOptional")})
                </span>
              )}
            </label>
            <Textarea
              id={id}
              value={reason}
              maxLength={500}
              required={reasonRequired}
              onChange={(event) => setReason(event.target.value)}
            />
          </div>
          <DialogFooter>
            {primaryAction ? null : (
              <DialogClose render={<Button type="button" variant="outline" />}>
                {t(destructive ? "modalClose" : "actionCancel")}
              </DialogClose>
            )}
            <Button
              type="submit"
              variant={
                destructive
                  ? "destructive"
                  : primaryAction
                    ? "outline"
                    : "default"
              }
              className={primaryAction ? "min-h-11" : undefined}
              disabled={
                pending || unavailable || (reasonRequired && !reason.trim())
              }
            >
              {teaching && pending ? t("formSaving") : submitLabel}
            </Button>
            {primaryAction}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
