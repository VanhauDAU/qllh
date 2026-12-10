/**
 * Ví dụ bằng lời cho chính sách thu đang chọn, dùng ngày thật (ngày bắt đầu
 * lớp, hoặc hôm nay). Chỉ để giáo viên hình dung; tính tiền thật thuộc M06.
 */
import { TUITION_LIMITS, type FeeUnit } from "@qllh/domain/client";
import type { FeePolicyDraft } from "./draft";

type Translate = (
  key: string,
  values?: Record<string, string | number>,
) => string;

const DAY = 86_400_000;

function parse(date?: string) {
  if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
    const value = new Date(`${date}T00:00:00Z`);
    if (!Number.isNaN(value.getTime())) return value;
  }
  const now = new Date();
  return new Date(
    Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()),
  );
}

const addDays = (date: Date, days: number) =>
  new Date(date.getTime() + days * DAY);

function addMonths(date: Date, months: number) {
  const next = new Date(date);
  const day = next.getUTCDate();
  next.setUTCDate(1);
  next.setUTCMonth(next.getUTCMonth() + months);
  const last = new Date(
    Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0),
  ).getUTCDate();
  next.setUTCDate(Math.min(day, last));
  return next;
}

export function tuitionExample(
  t: Translate,
  locale: string,
  unit: FeeUnit,
  policy: FeePolicyDraft,
  options: { startDate?: string; amount: number },
): string[] {
  const format = (date: Date) =>
    new Intl.DateTimeFormat(locale, {
      day: "2-digit",
      month: "2-digit",
      timeZone: "UTC",
    }).format(date);
  const start = parse(options.startDate);
  const due =
    policy.dueDays.trim() === ""
      ? TUITION_LIMITS.dueDaysDefault
      : Number(policy.dueDays);
  const dueDays = Number.isFinite(due) ? due : TUITION_LIMITS.dueDaysDefault;

  const cycleLine = (hours: boolean) => {
    const what = hours ? "Hours" : "Sessions";
    if (policy.cycle === "EVERY_N_SESSIONS")
      return t(`m02TuitionExample${what}_EVERY_N_SESSIONS`, {
        count: Number(policy.cycleSessions) || 8,
        days: dueDays,
      });
    if (policy.cycle === "UNTIL_PAID")
      return t(`m02TuitionExample${what}_UNTIL_PAID`, { days: dueDays });
    const end = new Date(
      Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0),
    );
    return t(`m02TuitionExample${what}_END_OF_MONTH`, {
      month: start.getUTCMonth() + 1,
      end: format(end),
      due: format(addDays(end, dueDays)),
    });
  };

  switch (unit) {
    case "COURSE":
      return [];
    case "HOUR":
      return [cycleLine(true)];
    case "SESSION": {
      if (policy.timing === "POSTPAID") return [cycleLine(false)];
      const renew = Number(policy.renewAtRemaining || "0");
      return [
        t("m02TuitionExamplePrepaidEnroll"),
        renew > 0
          ? t("m02TuitionExamplePrepaidRenew", { count: renew })
          : t("m02TuitionExamplePrepaidRenewEmpty"),
      ];
    }
    case "WEEK": {
      // Tuần bắt đầu từ thứ Hai của tuần khai giảng.
      const monday = addDays(start, -((start.getUTCDay() + 6) % 7));
      const sunday = addDays(monday, 6);
      if (policy.timing === "PREPAID")
        return [
          t("m02TuitionExampleWeek_PREPAID", {
            from: format(monday),
            to: format(sunday),
            due: format(monday),
          }),
        ];
      const send = addDays(sunday, 1);
      return [
        t("m02TuitionExampleWeek_POSTPAID", {
          from: format(monday),
          to: format(sunday),
          send: format(send),
          due: format(addDays(send, dueDays)),
        }),
      ];
    }
    case "MONTH": {
      const from =
        policy.period === "CALENDAR"
          ? new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), 1))
          : start;
      const to = addDays(addMonths(from, 1), -1);
      const key =
        policy.period === "STUDENT_START"
          ? "m02TuitionExampleMonthStudent"
          : "m02TuitionExampleMonth";
      if (policy.timing === "PREPAID")
        return [
          t(`${key}_PREPAID`, {
            from: format(from),
            to: format(to),
            due: format(from),
          }),
        ];
      const send = addDays(to, 1);
      return [
        t(`${key}_POSTPAID`, {
          from: format(from),
          to: format(to),
          send: format(send),
          due: format(addDays(send, dueDays)),
        }),
      ];
    }
  }
}
