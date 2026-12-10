import { getTranslations } from "next-intl/server";
import { CircleCheck, CircleSlash, Video } from "lucide-react";
import { getIntegrationAdminOverview, settingDefaults } from "@qllh/services";
import { Badge } from "@qllh/ui/components/badge";
import { cn } from "@qllh/ui/lib/utils";
import { DataPanel } from "../shared/data-panel";
import { MeetFlagToggle } from "./meet-flag-toggle";
import { SettingsTable, type SettingOverride } from "./settings-table";

/**
 * Thẻ Admin cho tích hợp Google Meet (thiết kế mục 6.6, 9.4): cờ bật/tắt,
 * giới hạn phòng mỗi giờ và số workspace đã kết nối — không có email/token.
 */
export async function MeetIntegrationCard({
  actor,
  overrides,
  locale,
  timeZone,
}: {
  actor: Parameters<typeof getIntegrationAdminOverview>[0];
  overrides: Map<string, SettingOverride>;
  locale: string;
  timeZone: string;
}) {
  const t = await getTranslations();
  const overview = await getIntegrationAdminOverview(actor);
  const flag = overrides.get("integrations.google_meet_enabled");
  const enabled =
    (flag?.value ?? settingDefaults["integrations.google_meet_enabled"]) ===
    true;
  const perHourKey = "integrations.meet_create_per_hour";
  const perHour = String(
    overrides.get(perHourKey)?.value ?? settingDefaults[perHourKey],
  );
  const number = new Intl.NumberFormat(locale);
  return (
    <DataPanel
      className="mb-4"
      title={t("adminMeetTitle")}
      description={t("adminMeetDescription")}
      actions={<MeetFlagToggle enabled={enabled} version={flag?.version} />}
    >
      <div className="grid gap-4 p-4 sm:grid-cols-3">
        <div className="flex items-start gap-3">
          <Video
            aria-hidden
            className={cn(
              "mt-0.5 size-5 shrink-0",
              enabled ? "text-primary" : "text-muted-foreground",
            )}
          />
          <div className="grid gap-1">
            <Badge
              variant={enabled ? "secondary" : "outline"}
              className="w-fit"
            >
              {enabled ? t("adminMeetOn") : t("adminMeetOff")}
            </Badge>
            <p
              className={cn(
                "flex items-start gap-1 text-xs",
                overview.configured
                  ? "text-muted-foreground"
                  : "text-destructive",
              )}
            >
              {overview.configured ? (
                <CircleCheck aria-hidden className="mt-px size-3.5 shrink-0" />
              ) : (
                <CircleSlash aria-hidden className="mt-px size-3.5 shrink-0" />
              )}
              {overview.configured
                ? t("adminMeetConfigured")
                : t("adminMeetNotConfigured")}
            </p>
          </div>
        </div>
        <div className="grid content-start gap-1">
          <p className="text-sm text-muted-foreground">
            {t("adminMeetActive")}
          </p>
          <p className="text-2xl font-semibold tabular-nums">
            {number.format(overview.active)}
          </p>
        </div>
        <div className="grid content-start gap-1">
          <p className="text-sm text-muted-foreground">
            {t("adminMeetNeedsReconnect")}
          </p>
          <p className="text-2xl font-semibold tabular-nums">
            {number.format(overview.needsReconnect)}
          </p>
        </div>
      </div>
      <div className="border-t">
        <SettingsTable
          rows={[
            {
              key: perHourKey,
              label: t("settingMeetPerHour"),
              value: perHour,
              display: number.format(Number(perHour)),
              override: overrides.get(perHourKey),
            },
          ]}
          locale={locale}
          timeZone={timeZone}
        />
      </div>
    </DataPanel>
  );
}
