"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useFormatter, useNow, useTranslations } from "next-intl";
import { Bell } from "lucide-react";
import { Button } from "@qllh/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@qllh/ui/components/dropdown-menu";
import { toast } from "@qllh/ui/components/sonner";
import { cn } from "@qllh/ui/lib/utils";
import { apiRequest, useErrorText } from "@/lib/api-client";

type NotificationItem = {
  id: string;
  kind: string;
  params: {
    className: string | null;
    count: number | null;
    /** M03: giờ bắt đầu buổi (ISO), hiển thị theo múi giờ người xem. */
    startsAt?: string | null;
    /** M04: mã buổi hiển thị (B003). */
    code?: string | null;
  };
  readAt: string | null;
  createdAt: string;
};

type NotificationPage = {
  items: NotificationItem[];
  unread: number;
  nextCursor: string | null;
};

/** Loại thông báo M02 có chuỗi riêng; loại lạ dùng chuỗi chung. */
const KNOWN_KINDS = new Set([
  "application_new",
  "application_stale",
  "class_completed_cancelled",
  "class_completed",
  "invitation_accepted",
  "invitation_declined",
  "invitation_expired",
  "waitlist_seat_available",
  "waitlist_stale",
]);

/** Loại thông báo M03 (lịch học, học viên) — chuỗi `m03ScheduleNotify_*`. */
const M03_KINDS = new Set([
  "lessons_published",
  "lesson_rescheduled",
  "lesson_cancelled",
  "lesson_restored",
  "lesson_reminder",
  "lesson_starting_soon",
  "lesson_link_missing",
  "lesson_location_missing",
  "membership_paused",
  "membership_returned",
  "membership_withdrawn",
  ...["submitted", "approved", "rejected"].flatMap((step) =>
    ["pause", "return", "withdraw"].map((kind) => `request_${step}_${kind}`),
  ),
  "seat_released",
  "pause_long",
]);

/** Loại thông báo M03 báo vắng/điểm danh/đối soát — chuỗi `m03AttendanceNotify_*`. */
const M03_ATTENDANCE_KINDS = new Set([
  "absence_submitted",
  "absence_edited",
  "absence_withdrawn",
  "absence_needs_reconfirm",
  "absence_reconfirm",
  "absence_approved",
  "absence_rejected",
  "attendance_recorded",
  "attendance_corrected",
  "attendance_voided",
  "dispute_opened",
  "dispute_withdrawn",
  "dispute_resolved_changed",
  "dispute_resolved_unchanged",
  "attendance_due",
  "attendance_warning",
]);

/** Loại thông báo M04 (tài liệu, nhật ký, lưu trữ) — chuỗi `m04Notify_*`. */
const M04_KINDS = new Set([
  "document_shared",
  "journal_published",
  "journal_republished",
  "journal_unpublished",
  "journal_hidden_lesson_cancelled",
  "journal_schedule_failed",
  "object_rejected",
  "object_failed",
  "quota_80",
  "quota_90",
  "quota_100",
]);

/** Loại thông báo tích hợp Google Meet — chuỗi `integrationNotify_*`. */
const INTEGRATION_KINDS = new Set([
  "lesson_link_updated",
  "google_reconnect_required",
]);

const POLL_MS = 60_000;

/**
 * Chuông thông báo (Q07): danh sách tối thiểu trong khung cổng giáo viên/học
 * viên. Bấm một thông báo → server đánh dấu đã đọc và kiểm tra lại quyền rồi
 * mới trả đường dẫn (NOTIFY-005).
 */
export function NotificationBell() {
  const t = useTranslations();
  const format = useFormatter();
  // Mốc "bây giờ" chung, cập nhật mỗi phút để "x phút trước" không bị đứng yên.
  const now = useNow({ updateInterval: 60_000 });
  const errorText = useErrorText();
  const router = useRouter();
  const [page, setPage] = useState<NotificationPage | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const result = await apiRequest<NotificationPage>(
      "/api/m02/notifications?limit=20",
    );
    if (result.ok) {
      setPage(result.data);
      setFailed(false);
    } else setFailed(true);
  }, []);

  useEffect(() => {
    // Tải lần đầu sau khi gắn (không chặn render khung cổng), rồi làm mới định kỳ.
    const first = setTimeout(() => void load(), 0);
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, POLL_MS);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [load]);

  const unread = page?.unread ?? 0;

  function message(item: NotificationItem) {
    const values = {
      className: item.params.className ?? t("m02AdmissionsNotifyUnknownClass"),
      count: item.params.count ?? 0,
      time: item.params.startsAt
        ? format.dateTime(new Date(item.params.startsAt), {
            weekday: "short",
            day: "numeric",
            month: "numeric",
            hour: "2-digit",
            minute: "2-digit",
          })
        : "",
      code: item.params.code ?? "",
    };
    if (M04_KINDS.has(item.kind)) return t(`m04Notify_${item.kind}`, values);
    if (INTEGRATION_KINDS.has(item.kind))
      return t(`integrationNotify_${item.kind}`, values);
    if (M03_KINDS.has(item.kind))
      return t(`m03ScheduleNotify_${item.kind}`, values);
    if (M03_ATTENDANCE_KINDS.has(item.kind))
      return t(`m03AttendanceNotify_${item.kind}`, values);
    return KNOWN_KINDS.has(item.kind)
      ? t(`m02AdmissionsNotify_${item.kind}`, values)
      : t("m02AdmissionsNotifyGeneric");
  }

  async function open(item: NotificationItem) {
    setBusy(true);
    const result = await apiRequest<{ href: string | null }>(
      "/api/m02/notifications/read",
      { body: { id: item.id } },
    );
    setBusy(false);
    if (!result.ok) {
      toast.error(errorText(result.code));
      return;
    }
    void load();
    if (result.data.href) router.push(result.data.href);
    else toast.info(t("m02AdmissionsNotifyNoAccess"));
  }

  async function markAll() {
    setBusy(true);
    const result = await apiRequest("/api/m02/notifications/read", {
      body: { all: true },
    });
    setBusy(false);
    if (!result.ok) toast.error(errorText(result.code));
    void load();
  }

  return (
    <DropdownMenu onOpenChange={(next) => (next ? void load() : undefined)}>
      <DropdownMenuTrigger
        aria-label={
          unread
            ? t("m02AdmissionsNotifyBellUnread", { count: unread })
            : t("m02AdmissionsNotifyBell")
        }
        render={<Button variant="ghost" size="icon-sm" className="relative" />}
      >
        <Bell />
        {unread ? (
          <span
            aria-hidden
            className="absolute -top-0.5 -right-0.5 flex min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] leading-4 font-semibold text-primary-foreground"
          >
            {unread > 99 ? "99+" : unread}
          </span>
        ) : null}
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-[min(22rem,calc(100vw-2rem))]"
      >
        <DropdownMenuGroup>
          <DropdownMenuLabel className="flex items-center justify-between gap-2">
            <span>{t("m02AdmissionsNotifyTitle")}</span>
            {unread ? (
              <Button
                variant="link"
                size="sm"
                className="h-auto p-0 text-xs"
                disabled={busy}
                onClick={() => void markAll()}
              >
                {t("m02AdmissionsNotifyMarkAll")}
              </Button>
            ) : null}
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        {failed && !page ? (
          <p role="alert" className="px-2 py-4 text-sm text-destructive">
            {t("m02AdmissionsNotifyLoadError")}
          </p>
        ) : !page ? (
          <p className="px-2 py-4 text-sm text-muted-foreground">
            {t("m02AdmissionsNotifyLoading")}
          </p>
        ) : page.items.length === 0 ? (
          <p className="px-2 py-4 text-sm text-muted-foreground">
            {t("m02AdmissionsNotifyEmpty")}
          </p>
        ) : (
          <DropdownMenuGroup className="max-h-96 overflow-y-auto">
            {page.items.map((item) => (
              <DropdownMenuItem
                key={item.id}
                disabled={busy}
                onClick={() => void open(item)}
                className="flex items-start gap-2 py-2"
              >
                <span
                  aria-hidden
                  className={cn(
                    "mt-1.5 size-2 shrink-0 rounded-full",
                    item.readAt ? "bg-transparent" : "bg-primary",
                  )}
                />
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span
                    className={cn(
                      "text-sm break-words whitespace-normal",
                      !item.readAt && "font-medium",
                    )}
                  >
                    {message(item)}
                    {item.readAt ? null : (
                      <span className="sr-only">
                        {" "}
                        {t("m02AdmissionsNotifyUnread")}
                      </span>
                    )}
                  </span>
                  <time
                    dateTime={item.createdAt}
                    className="text-xs text-muted-foreground"
                  >
                    {format.relativeTime(new Date(item.createdAt), now)}
                  </time>
                </span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuGroup>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
