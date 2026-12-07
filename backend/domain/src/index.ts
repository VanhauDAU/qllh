import { z } from "zod";
export const locales = ["vi", "zh-CN"] as const;
export type Locale = (typeof locales)[number];
export type Theme = "light" | "dark" | "system";
export type Role = "ADMIN" | "TEACHER" | "STUDENT";
export const localeSchema = z.enum(locales);
export function resolveTheme(preference: Theme, systemDark: boolean) {
  return preference === "system" ? (systemDark ? "dark" : "light") : preference;
}
export function formatTime(
  value: Date | string,
  timezone: string,
  locale: Locale = "vi",
) {
  return new Intl.DateTimeFormat(locale === "vi" ? "vi-VN" : "zh-CN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: timezone,
  }).format(new Date(value));
}
