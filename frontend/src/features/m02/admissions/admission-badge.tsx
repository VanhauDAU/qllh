import { useLocale, useTranslations } from "next-intl";
import type { FeeUnit } from "@qllh/domain/client";
import { Badge } from "@qllh/ui/components/badge";
import { cn } from "@qllh/ui/lib/utils";

type Tone = "success" | "warning" | "danger" | "info" | "neutral";

const tones: Record<string, Tone> = {
  PENDING: "warning",
  WAITLISTED: "info",
  INVITED: "info",
  ENROLLED: "success",
  ACCEPTED: "success",
  REJECTED: "danger",
  REVOKED: "danger",
  DECLINED: "neutral",
  WITHDRAWN: "neutral",
  EXPIRED: "neutral",
  CANCELLED: "neutral",
  UNVERIFIED: "neutral",
  ACTIVE: "success",
  PAUSED: "warning",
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

/**
 * Nhãn trạng thái đơn/lời mời M02. Cùng màu với StatusBadge của M01 nhưng
 * nhãn lấy từ khóa `m02AdmissionsStatus<Kind>_<MÃ>` để không đụng khóa lõi.
 */
export function AdmissionBadge({
  kind,
  status,
  className,
}: {
  kind: "Application" | "Invitation" | "Membership";
  status: string;
  className?: string;
}) {
  const t = useTranslations();
  const key = `m02AdmissionsStatus${kind}_${status}`;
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
      {t.has(key) ? t(key) : status}
    </Badge>
  );
}

/** Định dạng VND (BigInt/chuỗi số) theo locale. */
export function formatFee(
  value: bigint | string | number | null | undefined,
  locale: string,
) {
  if (value === null || value === undefined) return "—";
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "VND",
    maximumFractionDigits: 0,
  }).format(Number(value));
}

type Translate = (
  key: string,
  values?: Record<string, string | number>,
) => string;

/**
 * Học phí kèm hình thức tính, ví dụ "1.200.000 ₫ / tháng" hoặc
 * "1.500.000 ₫ / gói 8 buổi"; 0 là "Miễn phí". Không có hình thức (ẩn) thì
 * chỉ hiện số tiền. Dùng được ở cả server (`getTranslations`) lẫn client.
 */
export function feeText(
  t: Translate,
  locale: string,
  amount: bigint | string | number | null | undefined,
  unit?: FeeUnit | null,
  packageSessions?: number | null,
) {
  if (amount === null || amount === undefined) return "—";
  if (Number(amount) === 0) return t("m02ClassroomsFree");
  const fee = formatFee(amount, locale);
  if (!unit) return fee;
  return t(`m02ClassroomsFeePer_${unit}`, {
    fee,
    sessions: packageSessions ?? 0,
  });
}

/** Bản hook của `feeText` cho component client. */
export function useFeeText() {
  const t = useTranslations();
  const locale = useLocale();
  return (
    amount: bigint | string | number | null | undefined,
    unit?: FeeUnit | null,
    packageSessions?: number | null,
  ) => feeText(t, locale, amount, unit, packageSessions);
}
