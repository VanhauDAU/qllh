/**
 * Domain phần lịch học M03 (thiết kế M03 mục 5.2, 8.3–8.5, 11). Thuộc phần
 * schedule (Claude) theo docs/02-tong-quan/m03-phan-cong.md mục 3.
 */
import { z } from "zod";
import {
  addLocalDays,
  applyDstChoice,
  instantToLocal,
  localDaysBetween,
  resolveLocal,
  weekdayOf,
  type DstChoice,
  type LocalDate,
} from "./m03-time";
import {
  dstChoiceSchema,
  isoInstantSchema,
  lessonStatuses,
  localDateSchema,
  localTimeSchema,
  M03_LIMITS,
  m03ReasonSchema,
  recurrenceRuleSchema,
  timeZoneSchema,
  type RecurrenceRule,
} from "./m03";
import { lessonModes } from "./m02";

// ---------------------------------------------------------------------------
// Mở rộng lịch lặp (thuật toán 8.3) — hàm thuần, không đọc DB
// ---------------------------------------------------------------------------

export type ExpandedRowStatus =
  /** Sinh được giờ bắt đầu/kết thúc. */
  | "OK"
  /** Ngày nghỉ, bị bỏ qua (không trừ vào `count`). */
  | "HOLIDAY_SKIPPED"
  /** Giờ thiếu/lặp do DST mà giáo viên chưa chọn cách xử lý. */
  | "DST_CHOICE_REQUIRED"
  /** Giáo viên chọn SKIP cho giờ thiếu (không trừ vào `count`). */
  | "DST_SKIPPED";

export type ExpandedRow = {
  localDate: LocalDate;
  startLocal: string;
  durationMin: number;
  status: ExpandedRowStatus;
  /** Loại DST cần chọn (chỉ khi status = DST_CHOICE_REQUIRED). */
  dst?: "GAP" | "OVERLAP";
  dstChoice?: DstChoice;
  startsAt?: Date;
  endsAt?: Date;
  /** Giờ địa phương thật của lúc kết thúc (buổi qua nửa đêm/DST vẫn đúng). */
  endLocal?: string;
};

/** Khóa của một giờ địa phương trong `rule.dstChoices`. */
export function dstKey(localDate: LocalDate, startLocal: string) {
  return `${localDate} ${startLocal}`;
}

export function ruleEndDate(rule: RecurrenceRule) {
  return "untilDate" in rule.end ? rule.end.untilDate : null;
}

/**
 * Sinh các lần học theo giờ địa phương rồi đổi từng lần sang UTC (M03-D02).
 * Tuần tính từ Chủ nhật của tuần chứa `localStartDate`; nhảy tuần bằng cộng
 * ngày lịch, không cộng 168 giờ. Ngày nghỉ/ngoại lệ/SKIP không tính vào `count`
 * (SCHEDULE-013) nên lịch kéo dài cho đủ. `maxRows` chặn vòng lặp: trả thêm
 * đúng một dòng vượt để service biết đã quá giới hạn lô.
 */
export function expandRecurrence(input: {
  rule: RecurrenceRule;
  timezone: string;
  localStartDate: LocalDate;
  holidays: ReadonlySet<LocalDate>;
  maxRows: number;
  /** Ngày cuối cùng được xét (chặn lịch không có điểm dừng thực tế). */
  lastDate: LocalDate;
}): { rows: ExpandedRow[]; truncated: boolean } {
  const { rule, timezone, localStartDate, holidays } = input;
  const exclusions = new Set(rule.exclusions);
  const until = ruleEndDate(rule);
  const target = "count" in rule.end ? rule.end.count : null;
  const slots = [...rule.slots].sort(
    (a, b) => a.weekday - b.weekday || (a.startLocal < b.startLocal ? -1 : 1),
  );
  const firstWeek = addLocalDays(localStartDate, -weekdayOf(localStartDate));
  const rows: ExpandedRow[] = [];
  let counted = 0;
  const stopDate =
    until && localDaysBetween(until, input.lastDate) > 0
      ? until
      : input.lastDate;

  for (let week = 0; ; week += rule.intervalWeeks) {
    const weekStart = addLocalDays(firstWeek, week * 7);
    if (localDaysBetween(weekStart, stopDate) < 0) break;
    for (const slot of slots) {
      const localDate = addLocalDays(weekStart, slot.weekday);
      if (localDaysBetween(localStartDate, localDate) < 0) continue;
      if (localDaysBetween(localDate, stopDate) < 0) continue;
      if (target !== null && counted >= target) break;
      if (exclusions.has(localDate)) continue;
      const base = {
        localDate,
        startLocal: slot.startLocal,
        durationMin: slot.durationMin,
      };
      if (rule.skipHolidays && holidays.has(localDate)) {
        rows.push({ ...base, status: "HOLIDAY_SKIPPED" });
        continue;
      }
      const resolved = resolveLocal(localDate, slot.startLocal, timezone);
      const choice = rule.dstChoices[dstKey(localDate, slot.startLocal)];
      let startsAt: Date | null = null;
      if (resolved.kind === "OK") startsAt = resolved.instant;
      else if (resolved.kind === "GAP" && choice === "SKIP") {
        rows.push({ ...base, status: "DST_SKIPPED", dstChoice: choice });
        continue;
      } else
        startsAt = applyDstChoice(localDate, slot.startLocal, timezone, choice);
      counted += 1;
      if (!startsAt) {
        rows.push({
          ...base,
          status: "DST_CHOICE_REQUIRED",
          dst: resolved.kind === "GAP" ? "GAP" : "OVERLAP",
        });
      } else {
        const endsAt = new Date(startsAt.getTime() + slot.durationMin * 60_000);
        rows.push({
          ...base,
          status: "OK",
          ...(resolved.kind === "OK" ? {} : { dstChoice: choice }),
          startsAt,
          endsAt,
          endLocal: instantToLocal(endsAt, timezone).time,
        });
      }
      if (counted > input.maxRows) return { rows, truncated: true };
    }
    if (target !== null && counted >= target) break;
  }
  return { rows, truncated: false };
}

/** Tính giờ bắt đầu/kết thúc của một buổi lẻ theo giờ địa phương. */
export function resolveLessonTime(input: {
  localDate: LocalDate;
  startLocal: string;
  durationMin: number;
  timezone: string;
  dstChoice?: DstChoice | null;
}):
  | {
      ok: true;
      startsAt: Date;
      endsAt: Date;
      endLocal: string;
      dstChoice?: DstChoice;
    }
  | { ok: false; dst: "GAP" | "OVERLAP" } {
  const resolved = resolveLocal(
    input.localDate,
    input.startLocal,
    input.timezone,
  );
  const startsAt =
    resolved.kind === "OK"
      ? resolved.instant
      : input.dstChoice === "SKIP"
        ? null
        : applyDstChoice(
            input.localDate,
            input.startLocal,
            input.timezone,
            input.dstChoice,
          );
  if (!startsAt)
    return { ok: false, dst: resolved.kind === "GAP" ? "GAP" : "OVERLAP" };
  const endsAt = new Date(startsAt.getTime() + input.durationMin * 60_000);
  return {
    ok: true,
    startsAt,
    endsAt,
    endLocal: instantToLocal(endsAt, input.timezone).time,
    ...(resolved.kind === "OK" || !input.dstChoice
      ? {}
      : { dstChoice: input.dstChoice }),
  };
}

// ---------------------------------------------------------------------------
// Lịch dự kiến của lớp (M02) → quy tắc lặp (Q10 "Lưu và tạo lịch học")
// ---------------------------------------------------------------------------

function minutesOf(time: string) {
  const [h, m] = time.split(":").map(Number);
  return h! * 60 + m!;
}

/**
 * Quy tắc lặp từ lịch dự kiến của lớp; null khi thiếu dữ liệu (mục 8.12).
 * Giờ kết thúc ≤ giờ bắt đầu nghĩa là qua nửa đêm. Mỗi thứ dùng giờ bắt đầu
 * riêng nếu có (`plannedDayTimes`, Q16), cùng một thời lượng. Không có số buổi
 * lẫn ngày kết thúc = lớp chạy liên tục (`end: { open: true }`).
 */
export function ruleFromPlannedSchedule(plan: {
  plannedWeekdays: readonly number[];
  plannedStartTime: string | null;
  plannedEndTime: string | null;
  plannedDayTimes?: unknown;
  plannedSessions: number | null;
  expectedStart: LocalDate | null;
  expectedEnd: LocalDate | null;
}): { localStartDate: LocalDate; rule: RecurrenceRule } | null {
  if (
    plan.plannedWeekdays.length === 0 ||
    !plan.plannedStartTime ||
    !plan.plannedEndTime ||
    !plan.expectedStart
  )
    return null;
  let duration =
    minutesOf(plan.plannedEndTime) - minutesOf(plan.plannedStartTime);
  if (duration <= 0) duration += 24 * 60;
  if (
    duration < M03_LIMITS.lessonMinMinutes ||
    duration > M03_LIMITS.lessonMaxMinutes
  )
    return null;
  const dayTimes =
    plan.plannedDayTimes && typeof plan.plannedDayTimes === "object"
      ? (plan.plannedDayTimes as Record<string, unknown>)
      : {};
  const rule = recurrenceRuleSchema.safeParse({
    schemaVersion: 1,
    intervalWeeks: 1,
    slots: [...new Set(plan.plannedWeekdays)].map((weekday) => ({
      weekday,
      startLocal:
        typeof dayTimes[String(weekday)] === "string"
          ? dayTimes[String(weekday)]
          : plan.plannedStartTime,
      durationMin: duration,
    })),
    end: plan.plannedSessions
      ? { count: plan.plannedSessions }
      : plan.expectedEnd
        ? { untilDate: plan.expectedEnd }
        : { open: true },
    skipHolidays: true,
    exclusions: [],
    dstChoices: {},
  });
  return rule.success
    ? { localStartDate: plan.expectedStart, rule: rule.data }
    : null;
}

/** Lịch chạy liên tục (không có số buổi/ngày kết thúc). */
export function isOpenRule(rule: RecurrenceRule) {
  return "open" in rule.end;
}

// ---------------------------------------------------------------------------
// Schema lệnh (route chỉ parse rồi chuyển cho service)
// ---------------------------------------------------------------------------

const versionSchema = z.number().int().min(0);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => (value === "" ? null : value));
/** Link họp: chỉ `https:`, ≤ 2.048 ký tự (SCHEDULE-039/044). */
export const meetingUrlSchema = z
  .string()
  .trim()
  .max(2048)
  .url()
  .refine((value) => value.startsWith("https://"), "HTTPS_ONLY");
const durationSchema = z
  .number()
  .int()
  .min(M03_LIMITS.lessonMinMinutes)
  .max(M03_LIMITS.lessonMaxMinutes);

export const schedulePreviewSchema = z.object({
  localStartDate: localDateSchema,
  rule: recurrenceRuleSchema,
  /** Mặc định múi giờ lớp; đổi được để xem trước, không đổi múi giờ lớp. */
  timezone: timeZoneSchema.optional(),
  /** Múi giờ người xem (hiển thị thêm giờ theo TZ người xem). */
  viewerTimezone: timeZoneSchema.optional(),
});
export type SchedulePreviewInput = z.infer<typeof schedulePreviewSchema>;

export const scheduleCreateSchema = schedulePreviewSchema.extend({
  /** Hash của lần xem trước; khác thì PREVIEW_STALE (SCHEDULE-023). */
  previewHash: z.string().min(1).max(128),
  /** Công bố ngay các buổi hợp lệ trong cùng transaction. */
  publish: z.boolean().default(false),
  /** Bắt buộc khi có buổi đã qua (SCHEDULE-011). */
  pastReason: m03ReasonSchema.optional(),
  title: optionalText(M03_LIMITS.lessonTitleMax).optional(),
});
export type ScheduleCreateInput = z.infer<typeof scheduleCreateSchema>;

export const lessonCreateSchema = z
  .object({
    kind: z.enum(["REGULAR", "MAKEUP", "EXTRA"]),
    makeupForId: z.string().min(1).optional(),
    localDate: localDateSchema,
    startLocal: localTimeSchema,
    durationMin: durationSchema,
    dstChoice: dstChoiceSchema.optional(),
    title: optionalText(M03_LIMITS.lessonTitleMax).optional(),
    /** Không gửi = kế thừa từ lớp (SCHEDULE-038). */
    mode: z.enum(lessonModes).optional(),
    location: optionalText(300).optional(),
    meetingUrl: meetingUrlSchema.nullable().optional(),
    publish: z.boolean().default(false),
    pastReason: m03ReasonSchema.optional(),
  })
  .refine((value) => (value.kind === "MAKEUP") === Boolean(value.makeupForId), {
    message: "MAKEUP_LINK",
    path: ["makeupForId"],
  });
export type LessonCreateInput = z.infer<typeof lessonCreateSchema>;

export const lessonUpdateSchema = z.object({
  expectedVersion: versionSchema,
  scope: z.enum(["THIS", "THIS_AND_FOLLOWING", "ALL_FUTURE"]).default("THIS"),
  /** Chỉ phạm vi THIS được đổi ngày; cả chuỗi chỉ đổi giờ/thời lượng. */
  localDate: localDateSchema.optional(),
  startLocal: localTimeSchema.optional(),
  durationMin: durationSchema.optional(),
  /** Lựa chọn DST theo khóa "YYYY-MM-DD HH:MM" (một buổi hoặc cả chuỗi). */
  dstChoices: z.record(z.string(), dstChoiceSchema).default({}),
  title: optionalText(M03_LIMITS.lessonTitleMax).optional(),
  mode: z.enum(lessonModes).optional(),
  location: optionalText(300).optional(),
  /** null = xóa link; không gửi = giữ nguyên. */
  meetingUrl: meetingUrlSchema.nullable().optional(),
  /** Lý do: bắt buộc khi sát giờ, buổi đang diễn ra/đã qua hoặc đã hoàn thành. */
  reason: m03ReasonSchema.optional(),
  /** Cho phép ghi đè cả các buổi đã sửa riêng trong chuỗi (SCHEDULE-028). */
  overrideExceptions: z.boolean().default(false),
  /** Chỉ xem trước tác động, không ghi (mục 8.4). */
  dryRun: z.boolean().default(false),
});
export type LessonUpdateInput = z.infer<typeof lessonUpdateSchema>;

export const lessonVersionSchema = z.object({ expectedVersion: versionSchema });
export const lessonScheduleVisibilitySchema = lessonVersionSchema.extend({
  hidden: z.boolean(),
});
export const lessonCancelSchema = z.object({
  expectedVersion: versionSchema,
  reason: m03ReasonSchema,
  expectedPendingAssignments: z.number().int().min(0).optional(),
});
export const lessonReopenSchema = lessonCancelSchema.omit({
  expectedPendingAssignments: true,
});
export const lessonCompleteSchema = z.object({
  expectedVersion: versionSchema,
  note: optionalText(M03_LIMITS.reasonMax).optional(),
  /** Bắt buộc khi hoàn thành trước giờ kết thúc (SCHEDULE-036). */
  reason: m03ReasonSchema.optional(),
});
export const lessonBulkPublishSchema = z.object({
  lessons: z
    .array(z.object({ id: z.string().min(1), expectedVersion: versionSchema }))
    .min(1)
    .max(200),
});
/** Xóa nhiều buổi nháp một lần (chọn nhiều ở tab Lịch học). */
export const lessonBulkDeleteSchema = lessonBulkPublishSchema;
export const lessonNoteSchema = z.object({
  body: z.string().max(M03_LIMITS.lessonNoteMax),
  expectedVersion: versionSchema.nullable(),
});

const rangeSchema = z
  .object({ from: isoInstantSchema, to: isoInstantSchema })
  .refine(
    (value) => {
      const days = (Date.parse(value.to) - Date.parse(value.from)) / 86_400_000;
      return days > 0 && days <= M03_LIMITS.calendarRangeDaysMax;
    },
    { message: "RANGE_INVALID" },
  );

export const lessonListQuerySchema = z
  .object({
    from: isoInstantSchema,
    to: isoInstantSchema,
    classId: z.string().min(1).optional(),
    status: z.enum(lessonStatuses).optional(),
  })
  .and(rangeSchema);
export const memberLessonQuerySchema = rangeSchema;

export const holidayInputSchema = z.object({
  date: localDateSchema,
  name: z.string().trim().min(1).max(M03_LIMITS.holidayNameMax),
});
export const holidayQuerySchema = z.object({
  year: z.coerce.number().int().min(2000).max(2100),
});
