import { getTranslations } from "next-intl/server";
import { getAdminOperations, settingDefaults } from "@qllh/services";
import { m04SettingRows } from "@/features/m04/storage/admin-m04-settings";
import { m05SettingRows } from "@/features/m05/shared/admin-m05-settings";
import { formatBytes } from "@/lib/format";
import { DataPanel } from "../shared/data-panel";
import { PageHeader } from "../shared/page-header";
import { getViewer } from "../shared/viewer";
import { SettingsTable, type SettingOverride } from "./settings-table";
import { MeetIntegrationCard } from "./meet-integration-card";
import { VirusScanCard } from "./virus-scan-card";

const SETTINGS = [
  {
    key: "workspace.default_storage_bytes",
    label: "settingDefaultStorage",
    unit: "gb",
  },
  { key: "workspace.default_course_limit", label: "settingDefaultCourses" },
  { key: "workspace.default_class_limit", label: "settingDefaultClasses" },
  { key: "workspace.default_student_limit", label: "settingDefaultStudents" },
  { key: "ui.default_page_size", label: "settingPageSize" },
  { key: "auth.activation_hours", label: "settingActivationHours" },
] as const;

/** ADMIN-017→022: cấu hình tập trung; secret không bao giờ hiển thị ở đây. */
export async function SettingsScreen() {
  const t = await getTranslations();
  const { actor, locale, timeZone } = await getViewer();
  const { settings } = await getAdminOperations(actor);
  const overrides = new Map<string, SettingOverride>(
    settings.map((item) => [item.key, item]),
  );
  const general = SETTINGS.map((setting) => {
    const value = String(
      overrides.get(setting.key)?.value ?? settingDefaults[setting.key],
    );
    return {
      key: setting.key,
      label: t(setting.label),
      value,
      display: "unit" in setting ? formatBytes(value, locale) : value,
      unit: "unit" in setting ? setting.unit : undefined,
      override: overrides.get(setting.key),
    };
  });
  return (
    <>
      <PageHeader
        title={t("navSettings")}
        description={t("settingsPageDescription")}
      />
      <VirusScanCard
        override={overrides.get("media.virus_scan_enabled")}
        locale={locale}
        timeZone={timeZone}
      />
      <MeetIntegrationCard
        actor={actor}
        overrides={overrides}
        locale={locale}
        timeZone={timeZone}
      />
      <DataPanel>
        <SettingsTable rows={general} locale={locale} timeZone={timeZone} />
      </DataPanel>
      <DataPanel
        className="mt-4"
        title={t("m04SettingsTitle")}
        description={t("m04SettingsDescription")}
      >
        <SettingsTable
          rows={await m04SettingRows(overrides, locale)}
          locale={locale}
          timeZone={timeZone}
        />
      </DataPanel>
      <DataPanel
        className="mt-4"
        title={t("m05SettingsTitle")}
        description={t("m05SettingsDescription")}
      >
        <SettingsTable
          rows={await m05SettingRows(overrides, locale)}
          locale={locale}
          timeZone={timeZone}
        />
      </DataPanel>
      <p className="mt-3 text-xs text-muted-foreground">
        {t("settingsSecretsNote")}
      </p>
    </>
  );
}
