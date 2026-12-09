/** Định dạng dùng chung cho cả server và client; luôn theo múi giờ tài khoản. */
export const DEFAULT_TIMEZONE = "Asia/Ho_Chi_Minh";

// STORAGE-012: dung lượng dùng đơn vị thập phân (1 MB = 1.000.000 byte).
const GB = 1000 ** 3;
const MB = 1000 ** 2;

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
  if (bytes >= GB) return `${number.format(bytes / GB)} GB`;
  if (bytes >= MB) return `${number.format(bytes / MB)} MB`;
  if (bytes >= 1000) return `${number.format(bytes / 1000)} KB`;
  return `${number.format(bytes)} B`;
}

export function bytesToGb(value: bigint | number | string | null | undefined) {
  return Math.round((toNumber(value) / GB) * 100) / 100;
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
