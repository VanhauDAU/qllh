import { M02_LIMITS, type FeeUnit } from "@qllh/domain/client";

/** Thứ trong tuần theo `Date#getUTCDay`: 0 = Chủ nhật … 6 = Thứ bảy. Hiển thị bắt đầu từ Thứ hai. */
export const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;
export const SESSIONS_MAX = 500;

/** Giữ lại chữ số, bỏ số 0 đứng đầu, tối đa `maxDigits` chữ số (khớp `vndAmountSchema`). */
export function moneyDigits(
  input: string,
  maxDigits = M02_LIMITS.feeMaxDigits,
) {
  const digits = input.replace(/\D/g, "").replace(/^0+(?=\d)/, "");
  return digits.slice(0, maxDigits);
}

/** Định dạng phân cách hàng nghìn theo ngôn ngữ; dùng BigInt để không mất chính xác ở 15 chữ số. */
export function formatMoney(digits: string, locale: string) {
  if (!digits) return "";
  return new Intl.NumberFormat(locale).format(BigInt(digits));
}

/** Vị trí con trỏ sau khi định dạng: đứng sau đúng số chữ số đã có ở bên trái. */
export function caretAfterDigits(formatted: string, digitsBefore: number) {
  if (digitsBefore <= 0) return 0;
  let seen = 0;
  for (let index = 0; index < formatted.length; index += 1) {
    if (/\d/.test(formatted[index]!)) seen += 1;
    if (seen === digitsBefore) return index + 1;
  }
  return formatted.length;
}

/** Bỏ khoảng trắng; tự thêm `https://` khi người dùng dán link không có giao thức. */
export function normalizeUrl(raw: string) {
  const value = raw.trim();
  if (!value) return "";
  return /^[a-z][a-z\d+.-]*:\/\//i.test(value) ? value : `https://${value}`;
}

export type UrlProblem = "URL_INVALID" | "URL_HTTPS" | "URL_TOO_LONG";

export function urlProblem(value: string): UrlProblem | null {
  if (!value) return null;
  if (value.length > M02_LIMITS.urlMax) return "URL_TOO_LONG";
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return "URL_INVALID";
  }
  if (parsed.protocol !== "https:") return "URL_HTTPS";
  if (!parsed.hostname.includes(".") || parsed.hostname.endsWith("."))
    return "URL_INVALID";
  return null;
}

export function urlHost(value: string) {
  try {
    return new URL(value).hostname;
  } catch {
    return null;
  }
}

function parseDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value
    ? null
    : date;
}

/**
 * Lịch dự kiến: buổi đầu là ngày đầu tiên từ `start` rơi vào một thứ đã chọn,
 * ngày kết thúc là ngày của buổi thứ `sessions`. Chỉ là gợi ý để điền ngày
 * kết thúc; lịch học thật thuộc M03.
 */
export function plannedSchedule(
  start: string,
  weekdays: readonly number[],
  sessions: number,
) {
  const first = parseDate(start);
  const days = new Set(weekdays.filter((day) => day >= 0 && day <= 6));
  if (
    !first ||
    days.size === 0 ||
    !Number.isInteger(sessions) ||
    sessions < 1 ||
    sessions > SESSIONS_MAX
  )
    return null;
  // Đếm theo tuần trọn vẹn rồi đi nốt phần lẻ để không lặp hàng nghìn ngày.
  const fullWeeks = Math.floor((sessions - 1) / days.size);
  let remaining = sessions - fullWeeks * days.size;
  const cursor = new Date(first.getTime() + fullWeeks * 7 * 86_400_000);
  let firstSession: Date | null = null;
  for (let probe = new Date(first); !firstSession;) {
    if (days.has(probe.getUTCDay())) firstSession = probe;
    else probe = new Date(probe.getTime() + 86_400_000);
  }
  for (;;) {
    if (days.has(cursor.getUTCDay())) {
      remaining -= 1;
      if (remaining === 0) break;
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return {
    first: firstSession.toISOString().slice(0, 10),
    end: cursor.toISOString().slice(0, 10),
  };
}

export type ClassDraft = {
  name: string;
  description: string;
  capacity: string;
  baseFee: string;
  /** Hình thức tính học phí; `baseFee` là số tiền cho một đơn vị này. */
  feeUnit: FeeUnit;
  /** Số buổi mỗi gói (chuỗi chữ số), chỉ dùng khi `feeUnit = PACKAGE`. */
  feePackageSessions: string;
  mode: "ONLINE" | "IN_PERSON";
  location: string;
  meetingUrl: string;
  expectedStart: string;
  expectedEnd: string;
  sessions: string;
  weekdays: number[];
  startTime: string;
  endTime: string;
  timezone: string;
  /** Ngày kết thúc đang tự tính theo số buổi; sửa tay sẽ tắt nhưng vẫn giữ số buổi. */
  autoEnd: boolean;
};

export type FieldError =
  | { key: "m02ClassroomsErrLength"; values: { min: number; max: number } }
  | { key: "m02ClassroomsErrTooLong"; values: { max: number } }
  | { key: "m02ClassroomsErrCapacity"; values: { min: number; max: number } }
  | { key: "m02ClassroomsErrFee"; values: { max: number } }
  | {
      key: "m02ClassroomsErrPackageSessions";
      values: { min: number; max: number };
    }
  | { key: "m02ClassroomsErrUrl" | "m02ClassroomsErrHttps"; values?: never }
  | { key: "m02ClassroomsErrEndBeforeStart"; values?: never }
  | { key: "m02ClassroomsErrDate"; values?: never }
  | { key: "m02ClassroomsErrSessions"; values: { max: number } }
  | { key: "m02ClassroomsErrTimePair"; values?: never }
  | { key: "m02ClassroomsErrTimeOrder"; values?: never };

export function nameError(name: string): FieldError | null {
  const length = name.trim().length;
  return length < M02_LIMITS.nameMin || length > M02_LIMITS.nameMax
    ? {
        key: "m02ClassroomsErrLength",
        values: { min: M02_LIMITS.nameMin, max: M02_LIMITS.nameMax },
      }
    : null;
}

export function maxLengthError(value: string, max: number): FieldError | null {
  return value.trim().length > max
    ? { key: "m02ClassroomsErrTooLong", values: { max } }
    : null;
}

export function urlError(value: string): FieldError | null {
  const problem = urlProblem(value);
  if (!problem) return null;
  if (problem === "URL_TOO_LONG")
    return {
      key: "m02ClassroomsErrTooLong",
      values: { max: M02_LIMITS.urlMax },
    };
  return {
    key:
      problem === "URL_HTTPS" ? "m02ClassroomsErrHttps" : "m02ClassroomsErrUrl",
  };
}

export function capacityError(value: string, max = 100): FieldError | null {
  const number = Number(value);
  return value === "" || !Number.isInteger(number) || number < 1 || number > max
    ? { key: "m02ClassroomsErrCapacity", values: { min: 1, max } }
    : null;
}

export function packageSessionsError(value: string): FieldError | null {
  const number = Number(value);
  const max = M02_LIMITS.feePackageSessionsMax;
  return value === "" || !Number.isInteger(number) || number < 1 || number > max
    ? { key: "m02ClassroomsErrPackageSessions", values: { min: 1, max } }
    : null;
}

/** Trường học phí gửi lên server: số buổi mỗi gói chỉ gửi khi chọn gói. */
export function feePayload(draft: {
  baseFee: string;
  feeUnit: FeeUnit;
  feePackageSessions: string;
}) {
  return {
    baseFee: draft.baseFee || "0",
    feeUnit: draft.feeUnit,
    feePackageSessions:
      draft.feeUnit === "PACKAGE" ? Number(draft.feePackageSessions) : null,
  };
}

/** Kiểm tra giống `classInputSchema` của server để báo lỗi ngay khi nhập. */
export function validateClassDraft(draft: ClassDraft) {
  const errors: Partial<Record<keyof ClassDraft, FieldError>> = {};
  const set = (field: keyof ClassDraft, error: FieldError | null) => {
    if (error) errors[field] = error;
  };
  set("name", nameError(draft.name));
  set(
    "description",
    maxLengthError(draft.description, M02_LIMITS.descriptionMax),
  );
  set("capacity", capacityError(draft.capacity));
  if (draft.baseFee.length > M02_LIMITS.feeMaxDigits)
    set("baseFee", {
      key: "m02ClassroomsErrFee",
      values: { max: M02_LIMITS.feeMaxDigits },
    });
  if (draft.feeUnit === "PACKAGE")
    set("feePackageSessions", packageSessionsError(draft.feePackageSessions));
  if (draft.mode === "ONLINE") set("meetingUrl", urlError(draft.meetingUrl));
  else set("location", maxLengthError(draft.location, M02_LIMITS.locationMax));
  if (draft.expectedStart && !parseDate(draft.expectedStart))
    set("expectedStart", { key: "m02ClassroomsErrDate" });
  if (draft.expectedEnd && !parseDate(draft.expectedEnd))
    set("expectedEnd", { key: "m02ClassroomsErrDate" });
  else if (
    draft.expectedStart &&
    draft.expectedEnd &&
    draft.expectedEnd < draft.expectedStart
  )
    set("expectedEnd", { key: "m02ClassroomsErrEndBeforeStart" });
  if (Boolean(draft.startTime) !== Boolean(draft.endTime))
    set(draft.startTime ? "endTime" : "startTime", {
      key: "m02ClassroomsErrTimePair",
    });
  else if (draft.startTime && draft.endTime <= draft.startTime)
    set("endTime", { key: "m02ClassroomsErrTimeOrder" });
  if (draft.sessions) {
    const sessions = Number(draft.sessions);
    if (!Number.isInteger(sessions) || sessions < 1 || sessions > SESSIONS_MAX)
      set("sessions", {
        key: "m02ClassroomsErrSessions",
        values: { max: SESSIONS_MAX },
      });
  }
  return errors;
}

/** Số phút giữa hai giờ "HH:MM" (null nếu thiếu hoặc sai thứ tự). */
export function sessionMinutes(start: string, end: string) {
  const toMinutes = (value: string) => {
    const match = /^(\d{2}):(\d{2})$/.exec(value);
    return match ? Number(match[1]) * 60 + Number(match[2]) : null;
  };
  const from = toMinutes(start);
  const to = toMinutes(end);
  return from === null || to === null || to <= from ? null : to - from;
}

/** Múi giờ hay dùng cho lớp tiếng Trung; múi giờ hiện tại của lớp luôn có trong danh sách. */
export const COMMON_TIMEZONES = [
  "Asia/Ho_Chi_Minh",
  "Asia/Bangkok",
  "Asia/Shanghai",
  "Asia/Hong_Kong",
  "Asia/Taipei",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Asia/Seoul",
  "Australia/Sydney",
  "Europe/London",
  "Europe/Paris",
  "America/New_York",
  "America/Los_Angeles",
  "UTC",
] as const;
