import { getTranslations } from "next-intl/server";
import { ShieldAlert, ShieldCheck } from "lucide-react";
import { getScannerStatus } from "@qllh/services";
import { Badge } from "@qllh/ui/components/badge";
import { cn } from "@qllh/ui/lib/utils";
import { formatDateTime } from "@/lib/format";
import { DataPanel } from "../shared/data-panel";
import { VirusScanToggle } from "./virus-scan-toggle";

/** Trạng thái quét virus (công tắc của Admin) và tình trạng máy quét ClamAV. */
export async function VirusScanCard({
  override,
  locale,
  timeZone,
}: {
  override?: {
    value: unknown;
    version: number;
    reason: string;
    updatedAt: Date;
  };
  locale: string;
  timeZone: string;
}) {
  const t = await getTranslations();
  const scanner = await getScannerStatus();
  // VIRUS_SCANNER=none: không có máy quét nên quét luôn tắt, ẩn công tắc.
  const deployed = scanner !== "not_deployed";
  const enabled = deployed && override?.value !== false;
  const Icon = enabled ? ShieldCheck : ShieldAlert;
  return (
    <DataPanel
      className={cn("mb-4", !enabled && "border-destructive/40")}
      title={t("virusScanTitle")}
      description={t("virusScanDescription")}
      actions={
        deployed ? (
          <VirusScanToggle enabled={enabled} version={override?.version} />
        ) : undefined
      }
    >
      <div className="grid gap-4 p-4 sm:grid-cols-2">
        <div className="flex items-start gap-3">
          <Icon
            className={cn(
              "mt-0.5 size-5 shrink-0",
              enabled ? "text-primary" : "text-destructive",
            )}
            aria-hidden
          />
          <div className="grid gap-1">
            <Badge
              variant={enabled ? "secondary" : "destructive"}
              className="w-fit"
            >
              {enabled ? t("virusScanOn") : t("virusScanOff")}
            </Badge>
            <p className="text-sm text-muted-foreground">
              {!deployed
                ? t("virusScanNotDeployedHint")
                : enabled
                  ? t("virusScanOnHint")
                  : t("virusScanOffHint")}
            </p>
            {override && deployed ? (
              <p
                className="text-xs text-muted-foreground"
                title={override.reason}
              >
                {t("virusScanChangedAt", {
                  date: formatDateTime(override.updatedAt, locale, timeZone),
                  reason: override.reason,
                })}
              </p>
            ) : null}
          </div>
        </div>
        <div className="grid content-start gap-1">
          <p className="text-sm font-medium">{t("scannerStatus")}</p>
          <Badge
            variant={scanner === "ok" ? "secondary" : "outline"}
            className="w-fit"
          >
            {t(`scanner_${scanner}`)}
          </Badge>
          {enabled && scanner !== "ok" ? (
            <p className="text-xs text-destructive">{t("scannerDownHint")}</p>
          ) : null}
        </div>
      </div>
    </DataPanel>
  );
}
