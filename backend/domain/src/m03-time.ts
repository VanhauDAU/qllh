/**
 * Chuyển giờ địa phương ↔ instant UTC theo múi giờ IANA (thiết kế M03 mục 8.3,
 * ADR 0006 quyết định 2). Chỉ dùng `Intl` của runtime, không dependency.
 *
 * Quy ước kiểu:
 * - `LocalDate` = "YYYY-MM-DD", `LocalTime` = "HH:MM" (24 giờ).
 * - Instant là `Date` (UTC). Không bao giờ cộng `7 × 24h` để sang tuần sau:
 *   cộng ngày trên lịch địa phương rồi đổi lại sang instant.
 *
 * Mọi module M03 đổi giờ qua file này (re-export ở services/m03/shared/tz.ts).
 */

export type LocalDate = string;
export type LocalTime = string;

/** Cách xử lý giờ không tồn tại (DST nhảy tới) hoặc lặp hai lần (DST lùi). */
export const dstChoices = [
  "SHIFT_FORWARD",
  "SKIP",
  "EARLIER",
  "LATER",
] as const;
export type DstChoice = (typeof dstChoices)[number];

export type LocalResolution =
  | { kind: "OK"; instant: Date }
  | { kind: "GAP" }
  | { kind: "OVERLAP"; earlier: Date; later: Date };

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const MINUTE = 60_000;
const DAY = 86_400_000;

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function formatter(timeZone: string) {
  let value = formatterCache.get(timeZone);
  if (!value) {
    value = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      timeZoneName: "longOffset",
    });
    formatterCache.set(timeZone, value);
  }
  return value;
}

/** Mã IANA hợp lệ với runtime hiện tại (không nhận offset thô như "+07:00"). */
export function isValidTimeZone(timeZone: string) {
  if (!timeZone || /^[+-]/.test(timeZone)) return false;
  try {
    formatter(timeZone);
    return true;
  } catch {
    return false;
  }
}

function parts(instant: Date, timeZone: string) {
  const map: Record<string, string> = {};
  for (const part of formatter(timeZone).formatToParts(instant))
    map[part.type] = part.value;
  const offset = /GMT(?:([+-])(\d{2}):(\d{2}))?/.exec(map.timeZoneName ?? "");
  const offsetMinutes =
    offset && offset[1]
      ? (offset[1] === "-" ? -1 : 1) *
        (Number(offset[2]) * 60 + Number(offset[3]))
      : 0;
  return {
    date: `${map.year}-${map.month}-${map.day}`,
    time: `${map.hour}:${map.minute}`,
    offsetMinutes,
  };
}

/** Instant → ngày/giờ địa phương và offset (phút) tại múi giờ. */
export function instantToLocal(instant: Date, timeZone: string) {
  const value = parts(instant, timeZone);
  return { ...value, weekday: weekdayOf(value.date) };
}

/** Offset (phút, dương = phía đông UTC) của múi giờ tại một instant. */
export function offsetMinutesAt(instant: Date, timeZone: string) {
  return parts(instant, timeZone).offsetMinutes;
}

function parseDate(date: LocalDate) {
  const match = DATE_RE.exec(date);
  if (!match) throw new RangeError(`INVALID_LOCAL_DATE:${date}`);
  const [, y, m, d] = match;
  const ms = Date.UTC(Number(y), Number(m) - 1, Number(d));
  // Chặn ngày không tồn tại (2026-02-30) vì Date.UTC tự tràn sang tháng sau.
  if (new Date(ms).toISOString().slice(0, 10) !== date)
    throw new RangeError(`INVALID_LOCAL_DATE:${date}`);
  return ms;
}

function parseTime(time: LocalTime) {
  const match = TIME_RE.exec(time);
  if (!match) throw new RangeError(`INVALID_LOCAL_TIME:${time}`);
  return Number(match[1]) * 60 + Number(match[2]);
}

/** 0 = Chủ nhật … 6 = Thứ bảy (giống `Classroom.plannedWeekdays`). */
export function weekdayOf(date: LocalDate) {
  return new Date(parseDate(date)).getUTCDay();
}

/** Cộng ngày trên lịch (không phụ thuộc múi giờ, không DST). */
export function addLocalDays(date: LocalDate, days: number): LocalDate {
  return new Date(parseDate(date) + days * DAY).toISOString().slice(0, 10);
}

/** Số ngày lịch từ `from` tới `to` (có thể âm). */
export function localDaysBetween(from: LocalDate, to: LocalDate) {
  return Math.round((parseDate(to) - parseDate(from)) / DAY);
}

/**
 * Tất cả instant có giờ địa phương đúng `date time` tại `timeZone`:
 * 0 phần tử = giờ thiếu (DST nhảy tới), 1 = bình thường, 2 = giờ lặp (DST lùi).
 * Thử các offset quanh thời điểm đó (±1 ngày) rồi giữ instant format ngược lại khớp.
 */
export function localToInstants(
  date: LocalDate,
  time: LocalTime,
  timeZone: string,
): Date[] {
  const naive = parseDate(date) + parseTime(time) * MINUTE;
  const offsets = new Set(
    [naive - DAY, naive, naive + DAY].map(
      (probe) => parts(new Date(probe), timeZone).offsetMinutes,
    ),
  );
  const found = new Map<number, Date>();
  for (const offset of offsets) {
    const candidate = naive - offset * MINUTE;
    const local = parts(new Date(candidate), timeZone);
    if (local.date === date && local.time === time)
      found.set(candidate, new Date(candidate));
  }
  return [...found.values()].sort((a, b) => a.getTime() - b.getTime());
}

/** Phân loại một giờ địa phương: hợp lệ, rơi vào khoảng thiếu, hay bị lặp. */
export function resolveLocal(
  date: LocalDate,
  time: LocalTime,
  timeZone: string,
): LocalResolution {
  const instants = localToInstants(date, time, timeZone);
  if (instants.length === 0) return { kind: "GAP" };
  if (instants.length === 1) return { kind: "OK", instant: instants[0]! };
  return {
    kind: "OVERLAP",
    earlier: instants[0]!,
    later: instants[instants.length - 1]!,
  };
}

/**
 * Áp lựa chọn DST của giáo viên. Trả `null` khi giờ cần lựa chọn mà chưa chọn
 * (hoặc lựa chọn không áp dụng cho trường hợp đó), hoặc khi chọn `SKIP`.
 * - Giờ thiếu + SHIFT_FORWARD: dùng offset trước chuyển đổi, nên 02:30 New York
 *   ngày nhảy giờ thành 03:30 giờ mới (cùng khoảng cách tới nửa đêm).
 * - Giờ lặp + EARLIER/LATER: lần xuất hiện thứ nhất/thứ hai.
 */
export function applyDstChoice(
  date: LocalDate,
  time: LocalTime,
  timeZone: string,
  choice?: DstChoice | null,
): Date | null {
  const resolved = resolveLocal(date, time, timeZone);
  if (resolved.kind === "OK") return resolved.instant;
  if (resolved.kind === "GAP") {
    if (choice !== "SHIFT_FORWARD") return null;
    const naive = parseDate(date) + parseTime(time) * MINUTE;
    const before = parts(new Date(naive - DAY), timeZone).offsetMinutes;
    return new Date(naive - before * MINUTE);
  }
  if (choice === "EARLIER") return resolved.earlier;
  if (choice === "LATER") return resolved.later;
  return null;
}

/**
 * Mốc 00:00 địa phương của một ngày (ngày hiệu lực tạm nghỉ/thôi học — Q05).
 * Nếu 00:00 không tồn tại (một số múi giờ nhảy DST lúc nửa đêm) thì lấy thời
 * điểm hợp lệ đầu tiên của ngày đó.
 */
export function startOfLocalDay(date: LocalDate, timeZone: string) {
  return (
    applyDstChoice(date, "00:00", timeZone, "EARLIER") ??
    (applyDstChoice(date, "00:00", timeZone, "SHIFT_FORWARD") as Date)
  );
}
