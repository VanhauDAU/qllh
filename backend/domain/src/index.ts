import { z } from "zod";
export * from "./m01";
export * from "./m02";
export * from "./m02-tuition";
export * from "./m02-admissions";
export * from "./m03";
export * from "./m03-schedule";
export * from "./m04";
export * from "./m04-feedback";
export * from "./m04-lesson-plan";
export * from "./m05";
export * from "./m05-deadline";
export * from "./m05-grade";
export * from "./m05-assignment-rules";
export * from "./m05-assignments";
export * from "./m05-quiz";
export * from "./m05-quiz-blanks";
export * from "./m05-quiz-table";
export * from "./m04-program-publication";
export * from "./integrations";
export * from "./class-access-rules";
import { locales, type Locale, type Theme } from "./constants";
export { locales, type Locale, type Role, type Theme } from "./constants";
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
