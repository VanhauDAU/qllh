import { useTranslations } from "next-intl";
import { Badge } from "@qllh/ui/components/badge";
import { cn } from "@qllh/ui/lib/utils";

type Tone = "success" | "warning" | "danger" | "info" | "neutral";

const tones: Record<string, Tone> = {
  ACTIVE: "success",
  ACTIVATED: "success",
  APPROVED: "success",
  EXECUTED: "success",
  READY: "success",
  RESOLVED: "success",
  SENT: "success",
  PENDING_ACTIVATION: "warning",
  PENDING: "warning",
  CLOSURE_PENDING: "warning",
  DELETION_PENDING: "warning",
  IN_PROGRESS: "warning",
  FAILED_RETRYABLE: "warning",
  AWAITING_USER_CONSENT: "warning",
  LOCKED: "danger",
  FAILED_FINAL: "danger",
  REJECTED: "danger",
  DELETED: "danger",
  OPEN: "info",
  ARCHIVED: "neutral",
  CLOSED: "neutral",
  CANCELLED: "neutral",
  EXPIRED: "neutral",
  SKIPPED: "neutral",
};

const toneClass: Record<Tone, string> = {
  success:
    "bg-accent text-accent-foreground [&>span]:bg-primary dark:[&>span]:bg-primary",
  warning:
    "bg-amber-100 text-amber-900 dark:bg-amber-400/15 dark:text-amber-200 [&>span]:bg-amber-500",
  danger: "bg-destructive/10 text-destructive [&>span]:bg-destructive",
  info: "bg-sky-100 text-sky-900 dark:bg-sky-400/15 dark:text-sky-200 [&>span]:bg-sky-500",
  neutral: "bg-muted text-muted-foreground [&>span]:bg-muted-foreground",
};

/** Nhãn trạng thái thống nhất; nhãn chữ lấy từ khóa dịch `status_<MÃ>`. */
export function StatusBadge({
  status,
  label,
  className,
}: {
  status: string;
  /** Nhãn riêng khi trạng thái không có bản dịch `status_*` chung. */
  label?: string;
  className?: string;
}) {
  const t = useTranslations();
  const key = `status_${status}`;
  return (
    <Badge
      variant="secondary"
      className={cn(
        "gap-1.5 border-transparent font-medium",
        toneClass[tones[status] ?? "neutral"],
        className,
      )}
    >
      <span aria-hidden className="size-1.5 rounded-full" />
      {label ?? (t.has(key) ? t(key) : status)}
    </Badge>
  );
}
