import { getTranslations } from "next-intl/server";
import {
  CircleAlert,
  FileCheck2,
  FileX2,
  RefreshCw,
  ShieldOff,
  UploadCloud,
} from "lucide-react";
import type { M04StorageHealth } from "@qllh/services";
import { Badge } from "@qllh/ui/components/badge";
import { cn } from "@qllh/ui/lib/utils";
import { formatDateTime } from "@/lib/format";
import { DataPanel } from "@/features/portals/shared/data-panel";

/**
 * Tình trạng xử lý tệp M04 trên trang Lưu trữ của Admin (thiết kế 12.5).
 * Chỉ số đếm, không tên tệp (STORAGE-051/052).
 */
export async function AdminStorageHealth({
  health,
  locale,
  timeZone,
}: {
  health: M04StorageHealth;
  locale: string;
  timeZone: string;
}) {
  const t = await getTranslations();
  const number = new Intl.NumberFormat(locale);
  const counters = [
    {
      key: "pending",
      label: t("m04StoragePending"),
      value: health.pendingUploads,
      icon: UploadCloud,
      tone: "default",
    },
    {
      key: "processing",
      label: t("m04StorageProcessing"),
      value: health.processing,
      icon: FileCheck2,
      tone: "default",
    },
    {
      key: "retrying",
      label: t("m04StorageRetrying"),
      value: health.retrying,
      icon: RefreshCw,
      tone: health.retrying ? "warning" : "default",
    },
    {
      key: "missing",
      label: t("m04StorageMissing"),
      value: health.missingObjects,
      icon: CircleAlert,
      tone: health.missingObjects ? "danger" : "default",
      hint: health.missingObjects ? t("m04StorageMissingHint") : undefined,
    },
    {
      key: "rejected",
      label: t("m04StorageRejected7d"),
      value: health.rejected7d,
      icon: FileX2,
      tone: "default",
    },
  ] as const;
  return (
    <DataPanel
      className="mb-4"
      title={t("m04StorageHealthTitle")}
      description={t("m04StorageHealthDescription")}
    >
      <dl className="grid grid-cols-2 gap-px bg-border sm:grid-cols-3 xl:grid-cols-5">
        {counters.map((item) => {
          const Icon = item.icon;
          return (
            <div key={item.key} className="min-w-0 bg-card p-4">
              <dt className="flex items-center gap-2 text-sm text-muted-foreground">
                <Icon
                  aria-hidden
                  className={cn(
                    "size-4 shrink-0",
                    item.tone === "warning" &&
                      "text-amber-600 dark:text-amber-400",
                    item.tone === "danger" && "text-destructive",
                  )}
                />
                <span className="truncate">{item.label}</span>
              </dt>
              <dd
                className={cn(
                  "mt-1 text-2xl font-semibold tabular-nums",
                  item.tone === "danger" && "text-destructive",
                )}
              >
                {number.format(item.value)}
              </dd>
              {"hint" in item && item.hint ? (
                <p className="mt-1 text-xs text-muted-foreground">
                  {item.hint}
                </p>
              ) : null}
            </div>
          );
        })}
      </dl>
      <div className="grid gap-4 border-t p-4 sm:grid-cols-2">
        <div className="flex items-start gap-3">
          <ShieldOff
            aria-hidden
            className="mt-0.5 size-5 shrink-0 text-muted-foreground"
          />
          <div className="grid min-w-0 gap-1">
            <p className="text-sm font-medium">{t("m04StorageScanner")}</p>
            <Badge
              variant="secondary"
              className="w-fit max-w-full whitespace-normal"
            >
              {t("m04StorageScannerNotDeployed")}
            </Badge>
            <p className="text-sm text-muted-foreground">
              {t("m04StorageScannerHint")}
            </p>
          </div>
        </div>
        <div className="flex items-start gap-3">
          <RefreshCw
            aria-hidden
            className="mt-0.5 size-5 shrink-0 text-muted-foreground"
          />
          <div className="grid min-w-0 gap-1">
            <p className="text-sm font-medium">
              {t("m04StorageLastReconciled")}
            </p>
            <p className="text-sm tabular-nums">
              {health.lastReconciledAt
                ? formatDateTime(health.lastReconciledAt, locale, timeZone)
                : t("m04StorageNeverReconciled")}
            </p>
            <p className="text-sm text-muted-foreground">
              {t("m04StorageReconcileFixes", {
                count: health.reconcileFixes7d,
              })}
            </p>
          </div>
        </div>
      </div>
    </DataPanel>
  );
}
