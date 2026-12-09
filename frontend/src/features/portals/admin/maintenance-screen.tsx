import { getTranslations } from "next-intl/server";
import { Megaphone } from "lucide-react";
import { getAdminOperations, listAllAnnouncements } from "@qllh/services";
import { Badge } from "@qllh/ui/components/badge";
import { formatDateTime } from "@/lib/format";
import { DataPanel, EmptyState } from "../shared/data-panel";
import { PageHeader } from "../shared/page-header";
import { getViewer } from "../shared/viewer";
import {
  AnnouncementCreateAction,
  AnnouncementExpireAction,
  MaintenanceAction,
} from "./maintenance-actions";

function localized(value: unknown, locale: string) {
  const content = (value ?? {}) as Record<string, string>;
  return content[locale] ?? content.vi ?? Object.values(content)[0] ?? "";
}

/** ADMIN-025/026: chế độ bảo trì và thông báo toàn hệ thống. */
export async function MaintenanceScreen() {
  const t = await getTranslations();
  const { actor, locale, timeZone } = await getViewer();
  const [{ maintenance }, announcements] = await Promise.all([
    getAdminOperations(actor),
    listAllAnnouncements(actor),
  ]);
  const now = new Date();
  const mode = maintenance?.mode ?? "OFF";
  return (
    <>
      <PageHeader
        title={t("navMaintenance")}
        description={t("maintenancePageDescription")}
        actions={
          <MaintenanceAction mode={mode} version={maintenance?.version ?? 1} />
        }
      />
      <div className="grid gap-4">
        <DataPanel title={t("maintenanceCurrent")}>
          <dl className="grid gap-x-6 gap-y-3 p-4 text-sm sm:grid-cols-[10rem_minmax(0,1fr)]">
            <dt className="text-muted-foreground">{t("maintenanceMode")}</dt>
            <dd>
              <Badge variant={mode === "OFF" ? "secondary" : "destructive"}>
                {t(`maintenance_${mode}`)}
              </Badge>
            </dd>
            <dt className="text-muted-foreground">{t("scheduleWindow")}</dt>
            <dd>
              {maintenance?.startsAt || maintenance?.endsAt
                ? `${formatDateTime(maintenance?.startsAt, locale, timeZone)} → ${formatDateTime(maintenance?.endsAt, locale, timeZone)}`
                : t("scheduleImmediate")}
            </dd>
            <dt className="text-muted-foreground">{t("settingReason")}</dt>
            <dd>{maintenance?.reason ?? "—"}</dd>
            <dt className="text-muted-foreground">{t("maintenanceMessage")}</dt>
            <dd>{localized(maintenance?.message, locale) || "—"}</dd>
          </dl>
        </DataPanel>

        <DataPanel
          title={t("announcementTitle")}
          description={t("announcementHint")}
          actions={<AnnouncementCreateAction />}
        >
          {announcements.length ? (
            <ul className="divide-y">
              {announcements.map((item) => {
                const state =
                  item.expiresAt <= now
                    ? "EXPIRED"
                    : item.startsAt > now
                      ? "SCHEDULED"
                      : "LIVE";
                return (
                  <li
                    key={item.id}
                    className="flex flex-wrap items-start justify-between gap-3 px-4 py-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge
                          variant={state === "LIVE" ? "default" : "secondary"}
                        >
                          {t(`announcement_${state}`)}
                        </Badge>
                        <Badge variant="outline">
                          {t(`audience_${item.audience}`)}
                        </Badge>
                      </div>
                      <p className="text-sm">
                        {localized(item.content, locale)}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {formatDateTime(item.startsAt, locale, timeZone)} →{" "}
                        {formatDateTime(item.expiresAt, locale, timeZone)}
                      </p>
                    </div>
                    {state !== "EXPIRED" ? (
                      <AnnouncementExpireAction id={item.id} />
                    ) : null}
                  </li>
                );
              })}
            </ul>
          ) : (
            <EmptyState icon={Megaphone} title={t("announcementEmpty")} />
          )}
        </DataPanel>
      </div>
    </>
  );
}
