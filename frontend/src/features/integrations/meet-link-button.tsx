"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Copy, ExternalLink, Loader2, Video } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@qllh/ui/components/alert-dialog";
import { Button } from "@qllh/ui/components/button";
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverTitle,
  PopoverTrigger,
} from "@qllh/ui/components/popover";
import { toast } from "@qllh/ui/components/sonner";
import { cn } from "@qllh/ui/lib/utils";
import { apiRequest, useErrorText, useIdempotencyKey } from "@/lib/api-client";
import { useGoogleIntegration } from "./use-google-integration";

/** Kết quả lệnh tạo link Meet (lớp: `class`, buổi: `lesson`). */
export type MeetLinkResult = Record<string, unknown> & { replaced: boolean };

const RECONNECT_CODES = new Set([
  "GOOGLE_NOT_CONNECTED",
  "GOOGLE_RECONNECT_REQUIRED",
  "GOOGLE_SCOPE_MISSING",
]);

/**
 * Nút "Tạo link Google Meet" đặt cạnh ô link (thiết kế mục 9.2):
 * - tính năng tắt/thiếu env → ẩn hẳn;
 * - chưa kết nối/cần kết nối lại → popover giải thích + "Kết nối Google"
 *   (cửa sổ bật lên, form giữ nguyên) rồi tạo phòng luôn;
 * - đã có link → hỏi xác nhận thay; đang tạo → chỉ khóa nút này.
 */
export function MeetLinkButton<T extends MeetLinkResult>({
  endpoint,
  version,
  hasLink,
  published = false,
  blockedReason,
  onCreated,
  onStale,
  className,
}: {
  endpoint: string;
  version: number;
  hasLink: boolean;
  /** Buổi đã công bố: hộp xác nhận nói rõ học viên sẽ được báo. */
  published?: boolean;
  /** Có lý do chưa cho tạo (form đang sửa…): nút khóa, hiện lý do. */
  blockedReason?: string;
  onCreated: (result: T) => void;
  /** Dữ liệu đã cũ (STALE_VERSION): nơi gọi tải lại. */
  onStale?: () => void;
  className?: string;
}) {
  const t = useTranslations();
  const errorText = useErrorText();
  const idempotency = useIdempotencyKey();
  const google = useGoogleIntegration();
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [creating, setCreating] = useState(false);

  const status = google.status;
  if (!status?.available) return null;
  const needsConnect = !status.connected;

  async function create(replace: boolean) {
    setConfirmOpen(false);
    setCreating(true);
    const body = { version, replace };
    const result = await apiRequest<T>(endpoint, {
      body,
      idempotencyKey: idempotency.keyFor({ endpoint, body }),
    });
    setCreating(false);
    if (result.ok) {
      idempotency.reset();
      toast.success(t("meetCreated"));
      onCreated(result.data);
      return;
    }
    if (result.code === "MEETING_LINK_EXISTS") {
      setConfirmOpen(true);
      return;
    }
    if (RECONNECT_CODES.has(result.code)) {
      void google.refresh();
      setPopoverOpen(true);
    }
    toast.error(errorText(result.code));
    if (
      result.code === "STALE_VERSION" ||
      result.code === "LESSON_STATE_INVALID"
    )
      onStale?.();
  }

  function start() {
    if (hasLink) setConfirmOpen(true);
    else void create(false);
  }

  async function connectThenCreate() {
    const outcome = await google.connect();
    if (outcome.ok) {
      setPopoverOpen(false);
      toast.success(t("googleMeetConnected"));
      start();
      return;
    }
    if (outcome.code === "REDIRECTED") return;
    toast.error(errorText(outcome.code));
  }

  const label = creating ? t("meetCreating") : t("meetCreate");
  const icon = creating ? (
    <Loader2 aria-hidden className="animate-spin" />
  ) : (
    <Video aria-hidden />
  );
  const disabled = creating || Boolean(blockedReason);

  return (
    <div className={cn("grid gap-1", className)}>
      {needsConnect ? (
        <Popover open={popoverOpen} onOpenChange={setPopoverOpen}>
          <PopoverTrigger
            render={
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={disabled}
                className="w-fit"
              />
            }
          >
            {icon}
            {label}
          </PopoverTrigger>
          <PopoverContent>
            <PopoverTitle>{t("meetConnectTitle")}</PopoverTitle>
            <PopoverDescription>
              {status.status === "NEEDS_RECONNECT"
                ? t("meetReconnectBody")
                : t("meetConnectBody")}
            </PopoverDescription>
            <Button
              type="button"
              size="sm"
              disabled={google.connecting}
              onClick={() => void connectThenCreate()}
            >
              {google.connecting ? (
                <Loader2 aria-hidden className="animate-spin" />
              ) : null}
              {google.connecting
                ? t("googleMeetConnecting")
                : status.status === "NEEDS_RECONNECT"
                  ? t("googleMeetReconnect")
                  : t("googleMeetConnect")}
            </Button>
          </PopoverContent>
        </Popover>
      ) : (
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled}
          aria-busy={creating}
          onClick={start}
          className="w-fit"
        >
          {icon}
          {label}
        </Button>
      )}
      {blockedReason ? (
        <p className="text-xs text-muted-foreground">{blockedReason}</p>
      ) : null}
      <span aria-live="polite" className="sr-only">
        {creating ? t("meetCreating") : ""}
      </span>
      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("meetReplaceTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("meetReplaceBody")}
              {published ? ` ${t("meetReplacePublished")}` : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("actionCancel")}</AlertDialogCancel>
            <AlertDialogAction onClick={() => void create(true)}>
              {t("meetReplaceConfirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/**
 * Nhãn nguồn link "Google Meet · email chủ phòng" (mục 9.2) kèm sao chép và
 * "Mở Meet". Chỉ hiện khi link đang lưu được tạo bằng Google Meet.
 */
export function MeetLinkSource({
  url,
  ownerEmail,
  className,
}: {
  url: string;
  ownerEmail: string | null | undefined;
  className?: string;
}) {
  const t = useTranslations();
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      toast.success(t("meetCopied"));
    } catch {
      toast.error(t("error"));
    }
  }
  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-x-3 gap-y-1 text-xs",
        className,
      )}
    >
      <span className="inline-flex min-w-0 items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-400">
        <Video aria-hidden className="size-3.5 shrink-0" />
        <span className="truncate">
          {ownerEmail
            ? t("meetSourceLabel", { email: ownerEmail })
            : t("meetSourceLabelNoEmail")}
        </span>
      </span>
      <button
        type="button"
        onClick={() => void copy()}
        className="inline-flex min-h-8 items-center gap-1 rounded-md px-1.5 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <Copy aria-hidden className="size-3.5" />
        {t("meetCopy")}
      </button>
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex min-h-8 items-center gap-1 rounded-md px-1.5 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <ExternalLink aria-hidden className="size-3.5" />
        {t("meetOpen")}
      </a>
    </div>
  );
}

/**
 * Form tạo lớp chưa có mã lớp nên chưa tạo phòng được: nhắc tạo sau khi lưu
 * (chỉ khi tích hợp đang bật).
 */
export function MeetAfterSaveHint() {
  const t = useTranslations();
  const google = useGoogleIntegration();
  if (!google.status?.available) return null;
  return (
    <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
      <Video aria-hidden className="mt-px size-3.5 shrink-0" />
      {t("meetCreateAfterSave")}
    </p>
  );
}
