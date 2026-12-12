import { getTranslations } from "next-intl/server";
import {
  M05_FLAG_DEFAULTS,
  M05_SETTING_BOUNDS,
  M05_SETTING_DEFAULTS,
  type M05SettingKey,
} from "@qllh/domain";
import type {
  SettingOverride,
  SettingRow,
} from "@/features/portals/admin/settings-table";
import { formatBytes } from "@/lib/format";

const REMINDERS = "assignment.reminders_enabled" as const;

const messageKey = (key: string) => `m05Setting_${key.replace(".", "_")}`;

/** Hàng cấu hình M05 (thiết kế 5.5, 12.6) cho bảng cấu hình Admin. */
export async function m05SettingRows(
  overrides: Map<string, SettingOverride>,
  locale: string,
): Promise<SettingRow[]> {
  const t = await getTranslations();
  const number = new Intl.NumberFormat(locale);
  const rows = (Object.keys(M05_SETTING_DEFAULTS) as M05SettingKey[]).map(
    (key): SettingRow => {
      const override = overrides.get(key);
      const value = String(override?.value ?? M05_SETTING_DEFAULTS[key]);
      const bytes = key.endsWith("_bytes");
      return {
        key,
        label: t(messageKey(key)),
        value,
        display: bytes
          ? formatBytes(value, locale)
          : key.endsWith("_days")
            ? t("m04SettingUnitDays", { value: Number(value) })
            : number.format(Number(value)),
        unit: bytes ? "mb" : undefined,
        min: bytes ? 1 : M05_SETTING_BOUNDS[key][0],
        override,
      };
    },
  );
  const override = overrides.get(REMINDERS);
  const enabled = String(override?.value ?? M05_FLAG_DEFAULTS[REMINDERS]);
  const flag = { on: t("m05SettingOn"), off: t("m05SettingOff") };
  return [
    ...rows,
    {
      key: REMINDERS,
      label: t(messageKey(REMINDERS)),
      value: enabled,
      display: enabled === "true" ? flag.on : flag.off,
      flag,
      override,
    },
  ];
}
