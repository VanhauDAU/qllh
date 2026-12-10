import { M02_LIMITS, type FeeUnit } from "@qllh/domain/client";
import {
  feePolicyFromDraft,
  tuitionErrors,
  type FeePolicyDraft,
  type TuitionFieldError,
} from "../tuition/draft";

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
  /** Số tiền cho một đơn vị của hình thức `feeUnit`. */
  baseFee: string;
  feeUnit: FeeUnit;
  /** Chính sách thu (Q15), giữ chung giá trị nhập khi đổi qua lại hình thức. */
  feePolicy: FeePolicyDraft;
  mode: "ONLINE" | "IN_PERSON";
  location: string;
  meetingUrl: string;
  /** Ngày bắt đầu; ngày kết thúc luôn tự tính từ số buổi (Q16). */
  expectedStart: string;
  /** Tổng số buổi; để trống = lớp chạy liên tục. */
  sessions: string;
  weekdays: number[];
  startTime: string;
  /** Thời lượng mỗi buổi, nhập "90" hoặc "1h30". */
  duration: string;
  /** Giờ khác nhau cho mỗi ngày (Q16). */
  perDayTimes: boolean;
  /** Giờ bắt đầu từng thứ khi `perDayTimes`; thứ chưa nhập dùng `startTime`. */
  dayTimes: Partial<Record<number, string>>;
  timezone: string;
};

export type FieldError =
  | { key: "m02ClassroomsErrLength"; values: { min: number; max: number } }
  | { key: "m02ClassroomsErrTooLong"; values: { max: number } }
  | { key: "m02ClassroomsErrCapacity"; values: { min: number; max: number } }
  | { key: "m02ClassroomsErrFee"; values: { max: number } }
  | { key: "m02ClassroomsErrUrl" | "m02ClassroomsErrHttps"; values?: never }
  | { key: "m02ClassroomsErrDate"; values?: never }
  | { key: "m02ClassroomsErrStartRequired"; values?: never }
  | { key: "m02ClassroomsErrSessions"; values: { max: number } }
  | { key: "m02ClassroomsErrTimeRequired"; values?: never }
  | { key: "m02ClassroomsErrDuration"; values: { min: number; max: number } }
  | { key: "m02ClassroomsErrPastMidnight"; values?: never }
  | { key: "m02ClassroomsErrFeePolicy"; values?: never }
  | TuitionFieldError;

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

/** Giống `M03_LIMITS.lessonMinMinutes/lessonMaxMinutes` (schema M03 cần zod, không import ở client). */
export const DURATION_MIN = 15;
export const DURATION_MAX = 720;

/**
 * Thời lượng nhập tự do → phút: "90", "90p", "1h30", "1h", "1:30", "1.5h".
 * Trả null nếu không đọc được.
 */
export function parseDuration(raw: string): number | null {
  const value = raw.trim().toLowerCase().replace(/\s+/g, "");
  if (!value) return null;
  let match = /^(\d{1,4})(p|ph|phut|phút|m|min|分钟|分)?$/.exec(value);
  if (match) return Number(match[1]);
  match = /^(\d{1,2})(?:h|g|giờ|gio|小时|:)(\d{1,2})?(?:p|ph|m|分)?$/.exec(
    value,
  );
  if (match) return Number(match[1]) * 60 + Number(match[2] ?? 0);
  match = /^(\d{1,2})[.,](\d)(?:h|g|giờ|小时)$/.exec(value);
  if (match) return Number(match[1]) * 60 + Number(match[2]) * 6;
  return null;
}

const toMinutes = (time: string) => {
  const match = /^(\d{2}):(\d{2})$/.exec(time);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
};
const toTime = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** Giờ kết thúc = bắt đầu + thời lượng; null nếu thiếu dữ liệu hoặc qua nửa đêm. */
export function endTimeOf(start: string, durationMinutes: number | null) {
  const from = toMinutes(start);
  if (from === null || durationMinutes === null) return null;
  const end = from + durationMinutes;
  return end > 24 * 60 - 1 ? null : toTime(end);
}

/** Thời lượng (phút) từ giờ bắt đầu/kết thúc đã lưu, dạng chuỗi cho ô nhập. */
export function durationFrom(start?: string | null, end?: string | null) {
  const minutes = start && end ? sessionMinutes(start, end) : null;
  return minutes ? String(minutes) : "";
}

/** Giờ bắt đầu thực của một thứ (giờ riêng nếu bật, không thì giờ chung). */
export function startOfDay(
  draft: Pick<ClassDraft, "perDayTimes" | "dayTimes" | "startTime">,
  day: number,
) {
  return (draft.perDayTimes && draft.dayTimes[day]) || draft.startTime;
}

/** Ngày kết thúc tự tính: cần ngày bắt đầu, thứ học và số buổi; không thì null. */
export function computedEnd(draft: {
  expectedStart: string;
  weekdays: readonly number[];
  sessions: string;
}) {
  if (!draft.sessions) return null;
  return (
    plannedSchedule(draft.expectedStart, draft.weekdays, Number(draft.sessions))
      ?.end ?? null
  );
}

/** Lịch dự kiến gửi lên server (thời lượng → giờ kết thúc, ngày kết thúc tự tính). */
export function schedulePayload(draft: ClassDraft) {
  const minutes = parseDuration(draft.duration);
  const start = draft.startTime || null;
  const end = start ? endTimeOf(start, minutes) : null;
  const dayTimes: Record<string, string> = {};
  if (draft.perDayTimes && start && end)
    for (const day of draft.weekdays) {
      const time = draft.dayTimes[day];
      if (time && time !== start) dayTimes[String(day)] = time;
    }
  return {
    timezone: draft.timezone,
    plannedWeekdays: draft.weekdays,
    plannedStartTime: start && end ? start : null,
    plannedEndTime: start && end ? end : null,
    plannedDayTimes: Object.keys(dayTimes).length ? dayTimes : null,
    plannedSessions: draft.sessions ? Number(draft.sessions) : null,
    expectedStart: draft.expectedStart || null,
    expectedEnd: computedEnd(draft),
  };
}

/** Phần lịch của nháp từ dữ liệu lớp đã lưu (cài đặt lớp, nhân bản). */
export function scheduleDraftFrom(row: {
  plannedWeekdays?: number[] | null;
  plannedStartTime?: string | null;
  plannedEndTime?: string | null;
  plannedDayTimes?: Record<string, string> | null;
  plannedSessions?: number | null;
  expectedStart?: string | null;
  timezone: string;
}): Pick<
  ClassDraft,
  | "weekdays"
  | "startTime"
  | "duration"
  | "perDayTimes"
  | "dayTimes"
  | "sessions"
  | "expectedStart"
  | "timezone"
> {
  const dayTimes: Partial<Record<number, string>> = {};
  for (const [day, time] of Object.entries(row.plannedDayTimes ?? {}))
    dayTimes[Number(day)] = time;
  return {
    weekdays: row.plannedWeekdays ?? [],
    startTime: row.plannedStartTime ?? "",
    duration: durationFrom(row.plannedStartTime, row.plannedEndTime),
    perDayTimes: Object.keys(dayTimes).length > 0,
    dayTimes,
    sessions: row.plannedSessions ? String(row.plannedSessions) : "",
    expectedStart: row.expectedStart?.slice(0, 10) ?? "",
    timezone: row.timezone,
  };
}

/** Trường học phí gửi lên server. */
export function feePayload(
  draft: Pick<ClassDraft, "baseFee" | "feeUnit" | "feePolicy">,
) {
  return {
    baseFee: draft.baseFee || "0",
    feePolicy: feePolicyFromDraft(draft.feeUnit, draft.feePolicy),
  };
}

/** Lịch đủ để "Tạo và mở lớp" sinh buổi học (giống điều kiện mở lớp của mẫu). */
export function scheduleMissing(draft: ClassDraft) {
  const missing: Array<
    "weekdays" | "startTime" | "duration" | "expectedStart"
  > = [];
  if (!draft.weekdays.length) missing.push("weekdays");
  if (!draft.startTime) missing.push("startTime");
  if (parseDuration(draft.duration) === null) missing.push("duration");
  if (!draft.expectedStart) missing.push("expectedStart");
  return missing;
}

type DraftErrors = Partial<Record<keyof ClassDraft, FieldError>> & {
  /** Lỗi giờ riêng theo thứ. */
  dayTimeErrors?: Partial<Record<number, FieldError>>;
};

/** Kiểm tra giống `classInputSchema` của server để báo lỗi ngay khi nhập. */
export function validateClassDraft(draft: ClassDraft): DraftErrors {
  const errors: DraftErrors = {};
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
  if (Object.keys(tuitionErrors(draft.feeUnit, draft.feePolicy)).length)
    set("feePolicy", { key: "m02ClassroomsErrFeePolicy" });
  if (draft.mode === "ONLINE") set("meetingUrl", urlError(draft.meetingUrl));
  else set("location", maxLengthError(draft.location, M02_LIMITS.locationMax));

  if (!draft.expectedStart)
    set("expectedStart", { key: "m02ClassroomsErrStartRequired" });
  else if (!parseDate(draft.expectedStart))
    set("expectedStart", { key: "m02ClassroomsErrDate" });
  const minutes = parseDuration(draft.duration);
  const durationError: FieldError = {
    key: "m02ClassroomsErrDuration",
    values: { min: DURATION_MIN, max: DURATION_MAX },
  };
  if (
    draft.duration.trim() &&
    (minutes === null || minutes < DURATION_MIN || minutes > DURATION_MAX)
  )
    set("duration", durationError);
  if (draft.startTime && !draft.duration.trim()) set("duration", durationError);
  if (draft.duration.trim() && !draft.startTime)
    set("startTime", { key: "m02ClassroomsErrTimeRequired" });
  if (draft.startTime && minutes !== null && !errors.duration) {
    if (!draft.perDayTimes && !endTimeOf(draft.startTime, minutes))
      set("startTime", { key: "m02ClassroomsErrPastMidnight" });
    if (draft.perDayTimes)
      for (const day of draft.weekdays)
        if (!endTimeOf(startOfDay(draft, day), minutes))
          (errors.dayTimeErrors ??= {})[day] = {
            key: "m02ClassroomsErrPastMidnight",
          };
  }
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
