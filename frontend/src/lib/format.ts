/** Định dạng dùng chung cho cả server và client; luôn theo múi giờ tài khoản. */
export const DEFAULT_TIMEZONE = "Asia/Ho_Chi_Minh";

const GIB = 1024 ** 3;
const MIB = 1024 ** 2;

export function toNumber(value: bigint | number | string | null | undefined) {
  if (value === null || value === undefined) return 0;
  return typeof value === "number" ? value : Number(value);
}

export function formatBytes(
  value: bigint | number | string | null | undefined,
  locale: string,
) {
  const bytes = toNumber(value);
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  if (bytes >= GIB) return `${number.format(bytes / GIB)} GiB`;
  if (bytes >= MIB) return `${number.format(bytes / MIB)} MiB`;
  if (bytes >= 1024) return `${number.format(bytes / 1024)} KiB`;
  return `${number.format(bytes)} B`;
}

export function bytesToGib(value: bigint | number | string | null | undefined) {
  return Math.round((toNumber(value) / GIB) * 100) / 100;
}

export function formatDateTime(
  value: Date | string | null | undefined,
  locale: string,
  timeZone = DEFAULT_TIMEZONE,
) {
  if (!value) return "—";
  return new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
    hourCycle: "h23",
    timeZone,
  }).format(new Date(value));
}

export function formatDate(
  value: Date | string | null | undefined,
  locale: string,
  timeZone = DEFAULT_TIMEZONE,
) {
  if (!value) return "—";
  return new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeZone,
  }).format(new Date(value));
}

export function formatPercent(ratio: number, locale: string) {
  return new Intl.NumberFormat(locale, {
    style: "percent",
    maximumFractionDigits: 0,
  }).format(ratio);
}
