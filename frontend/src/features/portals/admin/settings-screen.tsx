import { getTranslations } from "next-intl/server";
import { getAdminOperations, settingDefaults } from "@qllh/services";
import { Badge } from "@qllh/ui/components/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@qllh/ui/components/table";
import { formatBytes, formatDateTime } from "@/lib/format";
import { DataPanel } from "../shared/data-panel";
import { PageHeader } from "../shared/page-header";
import { getViewer } from "../shared/viewer";
import { SettingEditAction } from "./setting-actions";
import { VirusScanCard } from "./virus-scan-card";

const SETTINGS = [
  {
    key: "workspace.default_storage_bytes",
    label: "settingDefaultStorage",
    unit: "gib",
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
  const overrides = new Map(settings.map((item) => [item.key, item]));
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
      <DataPanel>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-4">{t("settingKey")}</TableHead>
              <TableHead>{t("settingValue")}</TableHead>
              <TableHead>{t("settingSource")}</TableHead>
              <TableHead>{t("emailUpdated")}</TableHead>
              <TableHead className="pr-4 text-right">
                <span className="sr-only">{t("teacherActionsColumn")}</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {SETTINGS.map((setting) => {
              const override = overrides.get(setting.key);
              const value = String(
                override?.value ?? settingDefaults[setting.key],
              );
              return (
                <TableRow key={setting.key}>
                  <TableCell className="pl-4">
                    <div className="font-medium">{t(setting.label)}</div>
                  </TableCell>
                  <TableCell className="tabular-nums">
                    {"unit" in setting ? formatBytes(value, locale) : value}
                  </TableCell>
                  <TableCell>
                    <Badge variant={override ? "default" : "secondary"}>
                      {override ? t("settingOverridden") : t("settingDefault")}
                    </Badge>
                    {override?.reason ? (
                      <div
                        className="mt-1 max-w-56 truncate text-xs text-muted-foreground"
                        title={override.reason}
                      >
                        {override.reason}
                      </div>
                    ) : null}
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {override
                      ? formatDateTime(override.updatedAt, locale, timeZone)
                      : "—"}
                  </TableCell>
                  <TableCell className="pr-4 text-right">
                    <SettingEditAction
                      settingKey={setting.key}
                      label={t(setting.label)}
                      value={value}
                      unit={"unit" in setting ? setting.unit : undefined}
                      version={override?.version}
                    />
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </DataPanel>
      <p className="mt-3 text-xs text-muted-foreground">
        {t("settingsSecretsNote")}
      </p>
    </>
  );
}
