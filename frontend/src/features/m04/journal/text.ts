import { useLocale } from "next-intl";
import {
  m04Journal,
  type M04JournalTextKey,
} from "../../../../i18n/src/m04-journal";

export function useJournalText() {
  const locale = useLocale();
  const dictionary =
    m04Journal[locale === "en" || locale === "zh-CN" ? locale : "vi"];
  return (key: M04JournalTextKey): string => dictionary[key];
}

export function useJournalDate() {
  const locale = useLocale();
  const tag =
    locale === "vi" ? "vi-VN" : locale === "zh-CN" ? "zh-CN" : "en-US";
  return (value: string, withTime = false, timeZone?: string) =>
    new Intl.DateTimeFormat(
      tag,
      withTime
        ? { dateStyle: "medium", timeStyle: "short", timeZone }
        : { dateStyle: "medium", timeZone },
    ).format(new Date(value));
}

export function useJournalScheduleTime() {
  const locale = useLocale();
  const tag =
    locale === "vi" ? "vi-VN" : locale === "zh-CN" ? "zh-CN" : "en-US";
  return (value: string, timeZone: string) =>
    new Intl.DateTimeFormat(tag, {
      weekday: "long",
      hour: "2-digit",
      minute: "2-digit",
      timeZone,
    }).format(new Date(value));
}
