"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { GitCompareArrows, Loader2, TriangleAlert } from "lucide-react";
import { Button } from "@qllh/ui/components/button";
import { cn } from "@qllh/ui/lib/utils";

/**
 * Hộp báo xung đột phiên bản của cơ chế tự lưu dùng chung
 * (`useVersionedAutosave`): bản đang soạn được giữ, người dùng chọn giữ bản của
 * mình (ghi lên bản mới nhất) hoặc dùng bản đã lưu. Một hành động chính.
 */
export function AutosaveConflictNotice({
  onResolve,
  className,
}: {
  onResolve: (choice: "mine" | "server") => Promise<unknown>;
  className?: string;
}) {
  const t = useTranslations();
  const [busy, setBusy] = useState<"mine" | "server" | null>(null);
  const choose = async (choice: "mine" | "server") => {
    setBusy(choice);
    try {
      await onResolve(choice);
    } finally {
      setBusy(null);
    }
  };
  return (
    <div
      role="alert"
      className={cn(
        "grid gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-950 sm:flex sm:items-center sm:justify-between dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-100",
        className,
      )}
    >
      <div className="flex min-w-0 items-start gap-2">
        <GitCompareArrows aria-hidden className="mt-0.5 size-4 shrink-0" />
        <div className="min-w-0">
          <p className="text-sm font-semibold">{t("autosaveConflictTitle")}</p>
          <p className="text-xs opacity-90">{t("autosaveConflictBody")}</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2 sm:shrink-0">
        <Button
          variant="outline"
          className="min-h-11 flex-1 sm:flex-none"
          disabled={busy !== null}
          onClick={() => void choose("server")}
        >
          {busy === "server" ? (
            <Loader2 aria-hidden className="animate-spin" />
          ) : null}
          {t("autosaveUseServer")}
        </Button>
        <Button
          className="min-h-11 flex-1 sm:flex-none"
          disabled={busy !== null}
          onClick={() => void choose("mine")}
        >
          {busy === "mine" ? (
            <Loader2 aria-hidden className="animate-spin" />
          ) : null}
          {t("autosaveKeepMine")}
        </Button>
      </div>
    </div>
  );
}

/** Chưa lưu được và trình duyệt cũng không giữ được bản sao (`unprotected`). */
export function AutosaveUnprotectedNotice() {
  const t = useTranslations();
  return (
    <p
      role="alert"
      className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-100"
    >
      <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
      {t("autosaveNotKept")}
    </p>
  );
}
