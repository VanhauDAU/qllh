"use client";

import { useEffect, useRef, useState } from "react";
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
import { cn } from "@qllh/ui/lib/utils";
import { useNotificationCenter } from "@/features/realtime";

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
  // Dữ liệu do trung tâm thông báo giữ: cập nhật tức thì qua realtime (ADR 0012),
  // poll dự phòng 5 phút khi mất kết nối.
  const {
    page,
    failed,
    busy,
    load,
    open,
    markAll,
    message,
    bellOpen,
    setBellOpen,
  } = useNotificationCenter();
  const unread = page?.unread ?? 0;

  // Đọc cho trình đọc màn hình khi số chưa đọc tăng (không đọc ở lần tải đầu).
  const previous = useRef<number | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [pulse, setPulse] = useState(false);
  useEffect(() => {
    if (!page) return;
    const before = previous.current;
    previous.current = page.unread;
    if (before === null || page.unread <= before) return;
    const update = setTimeout(() => {
      setAnnouncement(t("realtimeNewCount", { count: page.unread - before }));
      setPulse(true);
    }, 0);
    const stop = setTimeout(() => setPulse(false), 1600);
    return () => {
      clearTimeout(update);
      clearTimeout(stop);
    };
  }, [page, t]);

  return (
    <DropdownMenu
      open={bellOpen}
      onOpenChange={(next) => {
        setBellOpen(next);
        if (next) void load();
      }}
    >
      <DropdownMenuTrigger
        aria-label={
          unread
            ? t("m02AdmissionsNotifyBellUnread", { count: unread })
            : t("m02AdmissionsNotifyBell")
        }
        render={<Button variant="ghost" size="icon-sm" className="relative" />}
      >
        <Bell
          className={cn(
            pulse && "motion-safe:animate-[bell-ring_0.6s_ease-in-out_2]",
          )}
        />
        {unread ? (
          <span
            aria-hidden
            className={cn(
              "absolute -top-0.5 -right-0.5 flex min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] leading-4 font-semibold text-primary-foreground",
              pulse && "motion-safe:animate-pulse",
            )}
          >
            {unread > 99 ? "99+" : unread}
          </span>
        ) : null}
        <span role="status" aria-live="polite" className="sr-only">
          {announcement}
        </span>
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
                    {format.relativeTime(
                      new Date(item.createdAt),
                      // Thông báo realtime mới hơn mốc "bây giờ" (cập nhật mỗi
                      // phút) hoặc lệch đồng hồ: không hiện "x giây nữa".
                      new Date(
                        Math.max(
                          now.getTime(),
                          new Date(item.createdAt).getTime(),
                        ),
                      ),
                    )}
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
