/**
 * Điểm duy nhất để đổi giờ địa phương ↔ UTC trong M03 (M03-D02/D03). Cài đặt
 * thuần ở @qllh/domain (m03-time.ts) để UI dùng chung; không tự cộng offset.
 */
export {
  addLocalDays,
  applyDstChoice,
  instantToLocal,
  isValidTimeZone,
  localDaysBetween,
  localToInstants,
  offsetMinutesAt,
  resolveLocal,
  startOfLocalDay,
  weekdayOf,
  type DstChoice,
  type LocalDate,
  type LocalResolution,
  type LocalTime,
} from "@qllh/domain";
