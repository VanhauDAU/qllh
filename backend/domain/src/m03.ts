/**
 * Domain M03 dùng chung (thiết kế M03 mục 5, 8, 11; ADR 0006). Thuộc phần nền —
 * sửa theo docs/02-tong-quan/m03-phan-cong.md. Schema riêng của từng phần đặt ở
 * m03-students.ts, m03-schedule.ts, m03-attendance.ts.
 */
import { z } from "zod";
import { dstChoices, isValidTimeZone } from "./m03-time";

export * from "./m03-time";

// ---------------------------------------------------------------------------
// Enum (khớp enum Prisma cùng tên)
// ---------------------------------------------------------------------------

export const membershipRequestKinds = ["PAUSE", "RETURN", "WITHDRAW"] as const;
export const membershipRequestStatuses = [
  "PENDING",
  "APPROVED",
  "REJECTED",
  "WITHDRAWN",
  "CANCELLED",
] as const;
export const recurrenceStatuses = ["ACTIVE", "ENDED"] as const;
export const lessonKinds = ["REGULAR", "MAKEUP", "EXTRA"] as const;
export const lessonStatuses = [
  "DRAFT",
  "SCHEDULED",
  "COMPLETED",
  "CANCELLED",
] as const;
export const lessonRevisionKinds = [
  "CREATED",
  "PUBLISHED",
  "RESCHEDULED",
  "EDITED",
  "CANCELLED",
  "RESTORED",
  "COMPLETED",
  "REOPENED",
  "CORRECTED",
] as const;
export const lessonChangeScopes = [
  "THIS",
  "THIS_AND_FOLLOWING",
  "ALL_FUTURE",
  "BULK",
] as const;
export const lessonJoinOutcomes = [
  "REDIRECTED",
  "DENIED_WINDOW",
  "DENIED_STATUS",
  "NO_LINK",
] as const;
export const reminderKinds = [
  "STUDENT_24H_WEB",
  "STUDENT_24H_EMAIL",
  "STUDENT_15M_WEB",
  "TEACHER_LINK_MISSING",
  "TEACHER_LOCATION_MISSING",
  "TEACHER_ATTENDANCE_30M",
  "TEACHER_ATTENDANCE_24H",
] as const;
export const rosterIneligibleReasons = [
  "PAUSED_AT_START",
  "JOINED_AFTER_START",
  "LEFT_BEFORE_START",
] as const;
export const attendanceStatuses = [
  "PRESENT",
  "LATE",
  "EXCUSED_ABSENCE",
  "UNEXCUSED_ABSENCE",
] as const;
export const attendanceRevisionKinds = [
  "CREATED",
  "CORRECTED",
  "VOIDED",
  "HISTORY_ADJUSTED",
] as const;
export const absenceStatuses = [
  "PENDING",
  "APPROVED",
  "REJECTED",
  "WITHDRAWN",
  "CANCELLED",
] as const;
export const absenceSources = ["STUDENT", "TEACHER_ON_BEHALF"] as const;
export const absenceRevisionKinds = [
  "SUBMITTED",
  "EDITED",
  "APPROVED",
  "REJECTED",
  "WITHDRAWN",
  "CANCELLED",
  "RESCHEDULED",
  "DECISION_CHANGED",
] as const;
export const disputeStatuses = [
  "OPEN",
  "RESOLVED_CHANGED",
  "RESOLVED_UNCHANGED",
  "WITHDRAWN",
] as const;

/**
 * Allowlist `MembershipChange.source` (F-03) — khớp CHECK
 * `membership_change_source` trong migration M03. Thêm giá trị mới phải thêm cả
 * migration.
 */
export const membershipChangeSources = [
  "INVITATION_ACCEPTED",
  "TEACHER_ADDED",
  "CLASS_COMPLETION",
  "CLASS_REOPEN",
  "TEACHER_PAUSE",
  "STUDENT_REQUEST",
  "TEACHER_RETURN",
  "TEACHER_WITHDRAW",
  "HISTORY_CORRECTION",
] as const;

export type MembershipRequestKind = (typeof membershipRequestKinds)[number];
export type MembershipRequestStatus =
  (typeof membershipRequestStatuses)[number];
export type LessonKind = (typeof lessonKinds)[number];
export type LessonStatus = (typeof lessonStatuses)[number];
export type LessonChangeScope = (typeof lessonChangeScopes)[number];
export type ReminderKind = (typeof reminderKinds)[number];
export type RosterIneligibleReason = (typeof rosterIneligibleReasons)[number];
export type AttendanceStatus = (typeof attendanceStatuses)[number];
export type AbsenceStatus = (typeof absenceStatuses)[number];
export type DisputeStatus = (typeof disputeStatuses)[number];
export type MembershipChangeSource = (typeof membershipChangeSources)[number];

/** Báo vắng/yêu cầu "hiện hành" (Q02). */
export const currentAbsenceStatuses = ["PENDING", "APPROVED"] as const;

// ---------------------------------------------------------------------------
// Giới hạn cố định (không cấu hình được)
// ---------------------------------------------------------------------------

export const M03_LIMITS = {
  lessonTitleMax: 150,
  lessonNoteMax: 5000,
  lessonMinMinutes: 15,
  lessonMaxMinutes: 12 * 60,
  /** Lịch không có điểm kết thúc: luôn có sẵn buổi trong chừng này tuần tới. */
  rollingWeeks: 8,
  reasonMax: 1000,
  studentNoteMax: 5000,
  attendanceNoteMax: 1000,
  attendancePrivateNoteMax: 2000,
  minutesMax: 720,
  tagLabelMax: 30,
  tagsPerStudent: 10,
  holidayNameMax: 100,
  recurrenceIntervalWeeksMax: 4,
  recurrenceSlotsMax: 14,
  recurrenceExclusionsMax: 366,
  csvEmailBatch: 20,
  /** Khoảng đọc lịch tối đa của một request (member_lessons chặn 400 ngày). */
  calendarRangeDaysMax: 400,
  joinEventRetentionDays: 180,
} as const;

/** Cấu hình Admin mới của M03 (thiết kế mục 5.4, biên duyệt ở Q11). */
export const M03_SETTING_DEFAULTS = {
  "schedule.max_lessons_per_batch": 100,
  "schedule.max_lessons_per_class": 500,
  "schedule.horizon_months": 24,
  "schedule.join_open_before_minutes": 15,
  "schedule.join_close_after_minutes": 30,
  "schedule.short_notice_hours": 2,
  "schedule.min_gap_warning_minutes": 15,
  "schedule.student_reminder_hours": 24,
  "schedule.student_reminder_minutes": 15,
  "attendance.edit_window_days": 7,
  "attendance.dispute_window_days": 7,
  "attendance.late_threshold_minutes": 10,
  "attendance.warn_rate_percent": 80,
  "attendance.warn_min_recorded": 5,
  "attendance.warn_consecutive_unexcused": 3,
  "attendance.absence_max_lessons_per_submit": 10,
  "student.pause_reminder_days": 30,
} as const;

export const M03_SETTING_BOUNDS: Record<
  keyof typeof M03_SETTING_DEFAULTS,
  readonly [number, number]
> = {
  "schedule.max_lessons_per_batch": [10, 200],
  "schedule.max_lessons_per_class": [50, 1000],
  "schedule.horizon_months": [3, 36],
  "schedule.join_open_before_minutes": [0, 60],
  "schedule.join_close_after_minutes": [0, 180],
  "schedule.short_notice_hours": [0, 24],
  "schedule.min_gap_warning_minutes": [0, 60],
  "schedule.student_reminder_hours": [1, 72],
  "schedule.student_reminder_minutes": [5, 120],
  "attendance.edit_window_days": [1, 30],
  "attendance.dispute_window_days": [1, 30],
  "attendance.late_threshold_minutes": [1, 60],
  "attendance.warn_rate_percent": [50, 100],
  "attendance.warn_min_recorded": [1, 20],
  "attendance.warn_consecutive_unexcused": [2, 10],
  "attendance.absence_max_lessons_per_submit": [1, 20],
  "student.pause_reminder_days": [7, 90],
};

export type M03SettingKey = keyof typeof M03_SETTING_DEFAULTS;

// ---------------------------------------------------------------------------
// Mã lỗi M03 (thiết kế mục 11). CLASS_FULL, WORKSPACE_LOCKED dùng lại M02.
// ---------------------------------------------------------------------------

export const m03ErrorCodes = [
  "LESSON_NOT_FOUND",
  "LESSON_OVERLAP",
  "LESSON_LIMIT_REACHED",
  "LESSON_HORIZON_EXCEEDED",
  "LESSON_DURATION_INVALID",
  "DST_CHOICE_REQUIRED",
  "PREVIEW_STALE",
  "LESSON_STATE_INVALID",
  "LESSON_HAS_DEPENDENTS",
  "MAKEUP_EXISTS",
  "PAST_REASON_REQUIRED",
  "SHORT_NOTICE_REASON_REQUIRED",
  "JOIN_NOT_OPEN",
  "JOIN_CLOSED",
  "JOIN_NOT_ALLOWED",
  "NO_MEETING_LINK",
  "ATTENDANCE_NOT_OPEN",
  "ATTENDANCE_STALE",
  "ATTENDANCE_DRAFT_STALE",
  "ROSTER_MISMATCH",
  "CORRECTION_REASON_REQUIRED",
  "ABSENCE_EXISTS",
  "ABSENCE_WINDOW_CLOSED",
  "ABSENCE_LIMIT",
  "DISPUTE_WINDOW_CLOSED",
  "DISPUTE_OPEN_EXISTS",
  "DISPUTE_NOT_OPEN",
  "ATTENDANCE_UNCHANGED",
  "MEMBERSHIP_NOT_FOUND",
  "MEMBERSHIP_STATE_INVALID",
  "MEMBERSHIP_REQUEST_PENDING",
  "TAG_LIMIT",
  "STUDENT_NOT_FOUND",
  "INVALID_TIMEZONE",
  "HOLIDAY_EXISTS",
  "HOLIDAY_NOT_FOUND",
  // Mã chung M01 (IdempotencyRecord) — lệnh tạo M03 gửi lại cùng key khác payload.
  "IDEMPOTENCY_CONFLICT",
] as const;
export type M03ErrorCode = (typeof m03ErrorCodes)[number];

// ---------------------------------------------------------------------------
// Mã hiển thị
// ---------------------------------------------------------------------------

/** Mã buổi trong lớp: B001, …, B999, B1000 (M03-D13). */
export function formatLessonCode(seq: number) {
  return `B${String(seq).padStart(3, "0")}`;
}

// ---------------------------------------------------------------------------
// Schema dùng chung
// ---------------------------------------------------------------------------

export const localDateSchema = z.iso.date();
export const localTimeSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "HH:MM");
export const timeZoneSchema = z
  .string()
  .min(1)
  .max(64)
  .refine(isValidTimeZone, "INVALID_TIMEZONE");
export const dstChoiceSchema = z.enum(dstChoices);
export const m03ReasonSchema = z
  .string()
  .trim()
  .min(1)
  .max(M03_LIMITS.reasonMax);
export const isoInstantSchema = z.iso.datetime({ offset: true });

export const recurrenceSlotSchema = z.object({
  weekday: z.number().int().min(0).max(6),
  startLocal: localTimeSchema,
  durationMin: z
    .number()
    .int()
    .min(M03_LIMITS.lessonMinMinutes)
    .max(M03_LIMITS.lessonMaxMinutes),
});

/**
 * Quy tắc lặp lưu ở `Recurrence.rule` (thiết kế 5.2). Điểm kết thúc là `count`
 * hoặc `untilDate` (SCHEDULE-005), hoặc `open` cho lớp chạy liên tục (M02 Q16,
 * sinh cuốn chiếu theo `M03_LIMITS.rollingWeeks`). `dstChoices` khóa theo
 * "YYYY-MM-DD HH:MM" giờ địa phương mà giáo viên đã chọn cách xử lý.
 */
export const recurrenceRuleSchema = z
  .object({
    schemaVersion: z.literal(1),
    intervalWeeks: z
      .number()
      .int()
      .min(1)
      .max(M03_LIMITS.recurrenceIntervalWeeksMax),
    slots: z
      .array(recurrenceSlotSchema)
      .min(1)
      .max(M03_LIMITS.recurrenceSlotsMax),
    end: z.union([
      z.object({ count: z.number().int().min(1).max(1000) }),
      z.object({ untilDate: localDateSchema }),
      /**
       * Lớp chạy liên tục (M02 Q16): sinh trước `rollingWeeks` tuần, job hằng
       * ngày tự sinh thêm để luôn giữ đủ khoảng đó.
       */
      z.object({ open: z.literal(true) }),
    ]),
    skipHolidays: z.boolean(),
    exclusions: z
      .array(localDateSchema)
      .max(M03_LIMITS.recurrenceExclusionsMax),
    dstChoices: z.record(z.string(), dstChoiceSchema),
  })
  .superRefine((rule, ctx) => {
    const seen = new Set<string>();
    for (const slot of rule.slots) {
      const key = `${slot.weekday} ${slot.startLocal}`;
      if (seen.has(key))
        ctx.addIssue({ code: "custom", message: "DUPLICATE_SLOT" });
      seen.add(key);
    }
  });
export type RecurrenceRule = z.infer<typeof recurrenceRuleSchema>;

/** `Lesson.localOrigin`: giờ địa phương giáo viên đã chọn (M03-D02). */
export const lessonLocalOriginSchema = z.object({
  localDate: localDateSchema,
  startLocal: localTimeSchema,
  endLocal: localTimeSchema,
  dstChoice: dstChoiceSchema.optional(),
});
export type LessonLocalOrigin = z.infer<typeof lessonLocalOriginSchema>;

// ---------------------------------------------------------------------------
// Quy tắc thuần
// ---------------------------------------------------------------------------

export const lessonTransitions: Record<LessonStatus, readonly LessonStatus[]> =
  {
    DRAFT: ["SCHEDULED"],
    SCHEDULED: ["SCHEDULED", "CANCELLED", "COMPLETED"],
    CANCELLED: ["SCHEDULED"],
    COMPLETED: ["SCHEDULED"],
  };

/** Nhãn thời gian tính lúc đọc, không lưu (SCHEDULE-024). */
export function lessonTimeLabel(
  lesson: { startsAt: Date; endsAt: Date },
  now: Date,
): "UPCOMING" | "ONGOING" | "PAST" {
  if (now < lesson.startsAt) return "UPCOMING";
  if (now < lesson.endsAt) return "ONGOING";
  return "PAST";
}
