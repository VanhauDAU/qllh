"use client";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { ChevronDown, CircleAlert, Info, Loader2 } from "lucide-react";
import type { ProgramPublicContent } from "@qllh/domain/client";
import { Button } from "@qllh/ui/components/button";
import { cn } from "@qllh/ui/lib/utils";
import { useErrorText } from "@/lib/api-client";
import { PublicContentPreview } from "../plan-view";
import type { ActionNotice } from "./use-confirmed-action";

/** Dòng thông tin trong hộp công bố; `error` được đọc ngay và nhận focus. */
export function Note({
  tone = "info",
  focus = false,
  children,
}: {
  tone?: "info" | "warning" | "error";
  focus?: boolean;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (focus) ref.current?.focus();
  }, [focus]);
  const Icon = tone === "info" ? Info : CircleAlert;
  return (
    <div
      ref={ref}
      tabIndex={focus ? -1 : undefined}
      role={tone === "error" ? "alert" : undefined}
      className={cn(
        "flex items-start gap-2 rounded-lg px-3 py-2 text-sm outline-none",
        tone === "info" && "bg-muted text-muted-foreground",
        tone === "warning" &&
          "bg-amber-500/10 text-amber-900 dark:text-amber-200",
        tone === "error" && "bg-destructive/10 text-destructive",
      )}
    >
      <Icon aria-hidden className="mt-0.5 size-4 shrink-0" />
      <div className="grid min-w-0 flex-1 justify-items-start gap-1.5 break-words [&_[data-slot=button]]:text-foreground">
        {children}
      </div>
    </div>
  );
}

/** Lỗi/xung đột của lần gửi vừa rồi, hiện ngay trong hộp. */
export function ActionFeedback({
  phase,
  notice,
  onCheck,
}: {
  phase: "idle" | "sending" | "unknown";
  notice: ActionNotice | null;
  onCheck: () => void;
}) {
  const t = useTranslations();
  const errorText = useErrorText();
  if (phase === "unknown")
    return (
      <Note tone="error" focus>
        <p className="font-medium">{t("m04PubUnknownTitle")}</p>
        <p>{t("m04PubUnknownBody")}</p>
        <Button variant="outline" className="min-h-11" onClick={onCheck}>
          {t("m04PubUnknownCheck")}
        </Button>
      </Note>
    );
  if (!notice) return null;
  return (
    <Note tone="error" focus>
      <p>
        {notice.kind === "stale"
          ? t("m04PubStaleNotice")
          : notice.kind === "notDone"
            ? t("m04PubNotDone")
            : errorText(notice.code)}
      </p>
    </Note>
  );
}

/** Phần "Xem trước bản học viên" mở ra tại chỗ, không chồng thêm hộp thoại. */
export function PreviewToggle({
  content,
  label,
}: {
  content: ProgramPublicContent;
  label?: string;
}) {
  const t = useTranslations();
  const text = label ?? t("m04PubPreviewToggle");
  const [open, setOpen] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open) body.current?.scrollIntoView({ block: "nearest" });
  }, [open]);
  return (
    <div className="overflow-hidden rounded-lg border">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex min-h-11 w-full items-center justify-between gap-2 px-3 text-left text-sm font-medium outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset"
      >
        {text}
        <ChevronDown
          aria-hidden
          className={cn("size-4 transition-transform", open && "rotate-180")}
        />
      </button>
      {open ? (
        <div
          ref={body}
          role="region"
          aria-label={text}
          tabIndex={0}
          className="max-h-72 overflow-y-auto border-t p-3 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset"
        >
          <PublicContentPreview content={content} />
        </div>
      ) : null}
    </div>
  );
}

export function ConfirmButton({
  busy,
  disabled,
  destructive,
  onClick,
  children,
}: {
  busy: boolean;
  disabled: boolean;
  destructive?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Button
      variant={destructive ? "destructive" : "default"}
      className="min-h-11"
      disabled={disabled || busy}
      onClick={onClick}
    >
      {busy ? <Loader2 aria-hidden className="animate-spin" /> : null}
      {children}
    </Button>
  );
}
