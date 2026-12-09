import { z } from "zod";
export * from "./m01";
export * from "./m02";
export * from "./m02-admissions";
export * from "./m03";
export * from "./m03-schedule";
export const locales = ["vi", "en", "zh-CN"] as const;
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
  const intlLocale =
    locale === "vi" ? "vi-VN" : locale === "zh-CN" ? "zh-CN" : "en";
  return new Intl.DateTimeFormat(intlLocale, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: timezone,
  }).format(new Date(value));
}

export * from "./m03-students";
