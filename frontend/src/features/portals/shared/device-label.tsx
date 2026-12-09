"use client";

import { useTranslations } from "next-intl";
import { Monitor, Smartphone, Tablet } from "lucide-react";

export type DeviceSummary = {
  device: string;
  browser: string;
  operatingSystem: string;
};

const icons = { Mobile: Smartphone, Tablet, Desktop: Monitor } as const;

export function DeviceIcon({ device }: { device: string }) {
  const Icon = icons[device as keyof typeof icons] ?? Monitor;
  return <Icon className="size-5 shrink-0 text-muted-foreground" />;
}

/** "Chrome · macOS"; giá trị chưa nhận ra được dịch theo locale. */
export function useDeviceLabel() {
  const t = useTranslations();
  return ({ browser, operatingSystem }: DeviceSummary) => {
    if (browser === "Unknown" && operatingSystem === "Unknown")
      return t("unknownDevice");
    const name = (value: string, other: string) =>
      value === "Other" || value === "Unknown" ? t(other) : value;
    return `${name(browser, "otherBrowser")} · ${name(operatingSystem, "otherSystem")}`;
  };
}
