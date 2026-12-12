"use client";
import { useFormatter, useTranslations } from "next-intl";
import type { ProgramReleaseMode } from "@qllh/domain/client";

type Pending = {
  mode: ProgramReleaseMode;
  dueAt: string | null;
};

/** Chữ cho mốc công bố: luôn theo múi giờ của lớp, kèm giờ máy khi khác. */
export function useProgramTime(timezone: string) {
  const t = useTranslations();
  const format = useFormatter();
  const at = (iso: string, year: boolean, zone = timezone) => {
    const date = new Date(iso);
    const time = format.dateTime(date, {
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      timeZone: zone,
    });
    const day = format.dateTime(date, {
      day: "numeric",
      month: "numeric",
      ...(year ? { year: "numeric" } : {}),
      timeZone: zone,
    });
    return `${time} ${day}`;
  };
  const full = (iso: string) => at(iso, true);
  const offset = (minutes: number) =>
    minutes % 1440 === 0 && minutes > 1440
      ? t("m04PubDays", { count: minutes / 1440 })
      : minutes % 60 === 0
        ? t("m04PubHours", { count: minutes / 60 })
        : t("m04PubMinutes", { count: minutes });
  return {
    full,
    short: (iso: string) => at(iso, false),
    /** Giờ trên máy người dùng, null khi trùng giờ lớp. */
    device(iso: string) {
      const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const mine = at(iso, true, zone);
      return mine === full(iso) ? null : mine;
    },
    offset,
    mode: (mode: ProgramReleaseMode, offsetMinutes: number | null) =>
      mode === "BEFORE_START" && offsetMinutes
        ? t("m04PubModeBefore", { offset: offset(offsetMinutes) })
        : t(`m04PubMode_${mode}`),
    /** Mốc của một lịch đang chờ, dùng giữa câu. */
    pending: (pending: Pending) =>
      pending.dueAt ? full(pending.dueAt) : t("m04PubShortAfter"),
  };
}
