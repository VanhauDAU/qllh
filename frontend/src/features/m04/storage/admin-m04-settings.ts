import { getTranslations } from "next-intl/server";
import {
  formatGroups,
  M04_SETTING_DEFAULTS,
  type M04SettingKey,
} from "@qllh/domain";
import type {
  SettingOverride,
  SettingRow,
} from "@/features/portals/admin/settings-table";
import { formatBytes } from "@/lib/format";

type Unit = "seconds" | "hours" | "days" | "mb" | "megapixels" | "count";

const ORDER: Array<{ key: M04SettingKey; unit: Unit }> = [
  { key: "storage.max_files_per_batch", unit: "count" },
  { key: "storage.max_parallel_uploads", unit: "count" },
  { key: "storage.multipart_threshold_bytes", unit: "mb" },
  { key: "storage.max_image_megapixels", unit: "megapixels" },
  ...formatGroups.map((group) => ({
    key: `storage.format_max_bytes.${group}` as M04SettingKey,
    unit: "mb" as const,
  })),
  { key: "storage.upload_url_ttl_seconds", unit: "seconds" },
  { key: "storage.signed_url_seconds", unit: "seconds" },
  { key: "storage.reservation_ttl_hours", unit: "hours" },
  { key: "storage.orphan_grace_days", unit: "days" },
  { key: "storage.trash_retention_days", unit: "days" },
  { key: "library.max_folders", unit: "count" },
  { key: "library.max_documents", unit: "count" },
  { key: "library.max_depth", unit: "count" },
  { key: "journal.autosave_seconds", unit: "seconds" },
  { key: "journal.max_templates", unit: "count" },
];

/** Hàng cấu hình M04 (thiết kế 5.5) cho bảng cấu hình Admin. */
export async function m04SettingRows(
  overrides: Map<string, SettingOverride>,
  locale: string,
): Promise<SettingRow[]> {
  const t = await getTranslations();
  const number = new Intl.NumberFormat(locale);
  return ORDER.map(({ key, unit }) => {
    const override = overrides.get(key);
    const value = String(override?.value ?? M04_SETTING_DEFAULTS[key]);
    const group = key.startsWith("storage.format_max_bytes.")
      ? key.slice("storage.format_max_bytes.".length)
      : null;
    const label = group
      ? t("m04Setting_format_max_bytes", {
          group: t(`m04FormatGroup_${group}`),
        })
      : t(`m04Setting_${key.slice(key.indexOf(".") + 1)}`);
    const amount = Number(value);
    const display =
      unit === "mb"
        ? formatBytes(value, locale)
        : unit === "seconds"
          ? t("m04SettingUnitSeconds", { value: amount })
          : unit === "hours"
            ? t("m04SettingUnitHours", { value: amount })
            : unit === "days"
              ? t("m04SettingUnitDays", { value: amount })
              : unit === "megapixels"
                ? t("m04SettingUnitMegapixels", { value: amount })
                : number.format(amount);
    return {
      key,
      label,
      value,
      display,
      unit: unit === "mb" ? "mb" : undefined,
      override,
    };
  });
}
