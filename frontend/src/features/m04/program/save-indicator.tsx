"use client";
import { useTranslations } from "next-intl";
import { AlertCircle, Check, Loader2, PencilLine } from "lucide-react";
import { cn } from "@qllh/ui/lib/utils";
import type { SaveStatus } from "@/lib/autosave/use-versioned-autosave";

/** Trạng thái tự lưu: Đang lưu… / Đã lưu / Lỗi. */
export function SaveIndicator({
  status,
  onRetry,
}: {
  status: SaveStatus | null;
  /** Lỗi mạng/máy chủ: chạm để gửi lại. */
  onRetry?: () => void;
}) {
  const t = useTranslations();
  if (!status) return null;
  const view = {
    // Đang gõ: chưa gửi gì, chỉ báo sẽ tự lưu khi dừng tay.
    pending: { icon: PencilLine, text: "m04ProgramEditing", spin: false },
    saving: { icon: Loader2, text: "m04ProgramSaving", spin: true },
    saved: { icon: Check, text: "m04ProgramSaved", spin: false },
    error: { icon: AlertCircle, text: "m04ProgramSaveError", spin: false },
    conflict: {
      icon: AlertCircle,
      text: "autosaveConflictStatus",
      spin: false,
    },
  }[status];
  if (status === "error" && onRetry)
    return (
      <button
        type="button"
        onClick={onRetry}
        className="inline-flex min-h-6 items-center gap-1 text-xs whitespace-nowrap text-destructive underline-offset-2 hover:underline"
      >
        <AlertCircle aria-hidden className="size-3.5" />
        <span role="status">{t("m04ProgramSaveError")}</span>
        <span aria-hidden>·</span>
        {t("autosaveRetry")}
      </button>
    );
  return (
    <span
      role="status"
      className={cn(
        "inline-flex items-center gap-1 text-xs whitespace-nowrap",
        status === "error"
          ? "text-destructive"
          : status === "conflict"
            ? "text-amber-700 dark:text-amber-300"
            : "text-muted-foreground",
      )}
    >
      <view.icon
        aria-hidden
        className={cn("size-3.5", view.spin && "animate-spin")}
      />
      {t(view.text as "m04ProgramSaving")}
    </span>
  );
}
