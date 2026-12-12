/**
 * Hợp đồng dùng chung M02 (khóa học, lớp học, tuyển sinh, lời mời).
 * Nguồn: docs/02-tong-quan/m02-thiet-ke-chi-tiet.md. File này thuộc phần nền
 * chung — mọi thay đổi phải theo docs/02-tong-quan/m02-phan-cong.md.
 * An toàn để import vào browser: không Prisma, không secret, không node:*.
 */
import { z } from "zod";
import {
  applicationLevels,
  M02_LIMITS,
  optionalApplicationFields,
} from "./constants";
import { checkFeePolicy, defaultFeePolicy } from "./m02-tuition";
import {
  emailSchema,
  personNameSchema,
  phoneSchema,
  timezoneSchema,
} from "./m01";

// ---------------------------------------------------------------------------
// Enum (khớp enum Prisma cùng tên)
// ---------------------------------------------------------------------------

export const courseStatuses = ["ACTIVE", "ARCHIVED"] as const;
export const classStatuses = [
  "DRAFT",
  "ACTIVE",
  "COMPLETED",
  "ARCHIVED",
] as const;
export const admissionStatuses = ["NOT_OPEN", "OPEN", "CLOSED"] as const;
export const lessonModes = ["ONLINE", "IN_PERSON"] as const;
export const seatDisplays = ["EXACT", "STATUS_ONLY"] as const;
export const completionModes = [
  "RESULTS_ONLY",
  "MATERIALS_AND_RESULTS",
] as const;
export const applicationStatuses = [
  "UNVERIFIED",
  "PENDING",
  "WAITLISTED",
  "INVITED",
  "ENROLLED",
  "REJECTED",
  "WITHDRAWN",
  "EXPIRED",
  "CANCELLED",
] as const;
export { applicationLevels } from "./constants";
export { feeUnits, type FeeUnit } from "./constants";
export const waitlistStatuses = [
  "WAITING",
  "INVITED",
  "WITHDRAWN",
  "CANCELLED",
] as const;
export const invitationStatuses = [
  "PENDING",
  "ACCEPTED",
  "DECLINED",
  "EXPIRED",
  "REVOKED",
] as const;
export const invitationSources = [
  "APPLICATION",
  "DIRECT",
  "WAITLIST",
  "EXISTING_STUDENT",
  "REJOIN",
] as const;
export const seatHoldStatuses = [
  "HELD",
  "CONSUMED",
  "RELEASED",
  "EXPIRED",
] as const;
export const membershipStatuses = [
  "ACTIVE",
  "PAUSED",
  "TRANSFERRED",
  "WITHDRAWN",
  "COMPLETED",
] as const;
export const invitationDeliveryStatuses = [
  "QUEUED",
  "SENT",
  "RETRYING",
  "FAILED",
] as const;
/** BV = báo vắng (M03), TL = tài liệu (M04), BT/BN = bài tập/bài nộp (M05). Khớp CHECK `code_counter_series`. */
export const codeSeries = [
  "KH",
  "L",
  "DK",
  "LM",
  "HV",
  "HP",
  "BV",
  "TL",
  "BT",
  "BN",
] as const;

export type CourseStatus = (typeof courseStatuses)[number];
export type ClassStatus = (typeof classStatuses)[number];
export type AdmissionStatus = (typeof admissionStatuses)[number];
export type LessonMode = (typeof lessonModes)[number];
export type SeatDisplay = (typeof seatDisplays)[number];
export type CompletionMode = (typeof completionModes)[number];
export type ApplicationStatus = (typeof applicationStatuses)[number];
export type ApplicationLevel = (typeof applicationLevels)[number];
export type WaitlistStatus = (typeof waitlistStatuses)[number];
export type InvitationStatus = (typeof invitationStatuses)[number];
export type InvitationSource = (typeof invitationSources)[number];
export type SeatHoldStatus = (typeof seatHoldStatuses)[number];
export type MembershipStatus = (typeof membershipStatuses)[number];
export type CodeSeries = (typeof codeSeries)[number];

// ---------------------------------------------------------------------------
// Giới hạn cố định theo SRS (không cấu hình được) — đơn vị byte thập phân
// ---------------------------------------------------------------------------

export { M02_LIMITS } from "./constants";

/** Khóa cấu hình Admin mới của M02 (registry M01-D07) và giá trị mặc định. */
export const M02_SETTING_DEFAULTS = {
  "admission.invitation_hold_hours": 48,
  "admission.waitlist_max": 200,
  "admission.applications_per_email_24h": 10,
  "admission.applications_per_ip_hour": 20,
  "admission.applications_per_workspace_24h": 300,
  "admission.reject_reapply_days": 7,
  "protection.minor_policy_version": "",
} as const;

export const M02_SETTING_BOUNDS = {
  "admission.invitation_hold_hours": [24, 168],
  "admission.waitlist_max": [1, 500],
  "admission.applications_per_email_24h": [1, 50],
  "admission.applications_per_ip_hour": [5, 200],
  "admission.applications_per_workspace_24h": [50, 5000],
  "admission.reject_reapply_days": [0, 90],
} as const;

// ---------------------------------------------------------------------------
// Mã lỗi M02 (envelope M01: { error: { code, messageKey, ... } })
// ---------------------------------------------------------------------------

export const m02ErrorCodes = [
  "COURSE_NAME_TAKEN",
  "CLASS_NAME_TAKEN",
  "COURSE_HAS_OPEN_CLASSES",
  "COURSE_HAS_CLASSES",
  "COURSE_ARCHIVED",
  "CLASS_STATE_INVALID",
  "FEE_CHOICE_INVALID",
  "CLASS_HAS_BUSINESS_DATA",
  "CLASS_FIELDS_INCOMPLETE",
  "CAPACITY_BELOW_OCCUPIED",
  "CAPACITY_ABOVE_LIMIT",
  "CLASS_LIMIT_REACHED",
  "COURSE_LIMIT_REACHED",
  "CLASS_FULL",
  "WORKSPACE_STUDENT_LIMIT",
  "WAITLIST_FULL",
  "ADMISSION_CLOSED",
  "APPLICATION_COOLDOWN",
  "APPLICATION_STATE_INVALID",
  "ALREADY_MEMBER",
  "INVITATION_PENDING_EXISTS",
  "INVITATION_EXPIRED",
  "INVITATION_NOT_PENDING",
  "INVITATION_NOT_FOR_ACCOUNT",
  "ROLE_NOT_ELIGIBLE",
  "PROFILE_INCOMPLETE",
  "CONSENT_REQUIRED",
  "INVITATION_RESEND_LIMIT",
  "RESEND_TOO_SOON",
  "WAITLIST_BYPASS_REASON_REQUIRED",
  "WORKSPACE_LOCKED",
  "CLASS_NOT_FOUND",
  "COURSE_NOT_FOUND",
  "INVALID_CURSOR",
  "CREDENTIAL_NOT_REISSUABLE",
] as const;
export type M02ErrorCode = (typeof m02ErrorCodes)[number];

// ---------------------------------------------------------------------------
// Chuẩn hóa tên, tìm kiếm, mã hiển thị
// ---------------------------------------------------------------------------

/** Tên dùng so trùng: NFC, trim, gộp khoảng trắng, chữ thường; giữ dấu/chữ Hán. */
export function normalizeName(value: string) {
  return value
    .normalize("NFC")
    .trim()
    .replace(/\s+/g, " ")
    .toLocaleLowerCase("vi");
}

export { toSearchText } from "./constants";

/** KH001…KH999, KH1000… — đệm tối thiểu 3 chữ số, tự mở rộng. */
export function formatCode(series: CodeSeries, value: number) {
  if (!Number.isInteger(value) || value < 1)
    throw new Error("INVALID_CODE_VALUE");
  return `${series}${String(value).padStart(3, "0")}`;
}

// ---------------------------------------------------------------------------
// Quy tắc thuần (dùng chung service + UI, không thay kiểm tra server)
// ---------------------------------------------------------------------------

export type ClassOccupancy = {
  capacity: number;
  active: number;
  pausedKeepingSeat: number;
  liveHolds: number;
};

/** C20: chỗ chiếm = ACTIVE + PAUSED giữ chỗ + hold còn hạn. */
export function occupiedSeats(o: ClassOccupancy) {
  return o.active + o.pausedKeepingSeat + o.liveHolds;
}

export function availableSeats(o: ClassOccupancy) {
  return Math.max(0, o.capacity - occupiedSeats(o));
}

export type EffectiveAdmission = "NOT_OPEN" | "SCHEDULED" | "OPEN" | "CLOSED";

/** Tuyển sinh hiệu lực (mục 7.1): lớp ACTIVE ∧ workspace ACTIVE ∧ OPEN ∧ trong cửa sổ. */
export function effectiveAdmission(
  input: {
    classStatus: ClassStatus;
    workspaceActive: boolean;
    admissionStatus: AdmissionStatus;
    opensAt: Date | null;
    closesAt: Date | null;
  },
  now: Date,
): EffectiveAdmission {
  if (input.classStatus !== "ACTIVE" || !input.workspaceActive)
    return input.admissionStatus === "NOT_OPEN" ? "NOT_OPEN" : "CLOSED";
  if (input.admissionStatus === "NOT_OPEN") return "NOT_OPEN";
  if (input.admissionStatus === "CLOSED") return "CLOSED";
  if (input.closesAt && now >= input.closesAt) return "CLOSED";
  if (input.opensAt && now < input.opensAt) return "SCHEDULED";
  return "OPEN";
}

/** Lời mời PENDING quá hạn được coi là hết hạn ngay cả khi sweeper chưa chạy. */
export function isInvitationLive(
  status: InvitationStatus,
  expiresAt: Date,
  now: Date,
) {
  return status === "PENDING" && expiresAt.getTime() > now.getTime();
}

export const classTransitions: Record<ClassStatus, readonly ClassStatus[]> = {
  DRAFT: ["ACTIVE"],
  ACTIVE: ["COMPLETED"],
  COMPLETED: ["ACTIVE", "ARCHIVED"],
  ARCHIVED: ["COMPLETED"],
};

export const applicationTransitions: Record<
  ApplicationStatus,
  readonly ApplicationStatus[]
> = {
  UNVERIFIED: ["PENDING", "WAITLISTED", "CANCELLED"],
  PENDING: ["WAITLISTED", "INVITED", "REJECTED", "WITHDRAWN", "CANCELLED"],
  WAITLISTED: ["INVITED", "REJECTED", "WITHDRAWN", "CANCELLED"],
  INVITED: ["ENROLLED", "WITHDRAWN", "EXPIRED", "CANCELLED", "INVITED"],
  REJECTED: ["PENDING"],
  ENROLLED: [],
  WITHDRAWN: [],
  EXPIRED: [],
  CANCELLED: [],
};

/** Đơn còn hiệu lực (khóa partial unique application_*_open). */
export const openApplicationStatuses = [
  "UNVERIFIED",
  "PENDING",
  "WAITLISTED",
  "INVITED",
] as const satisfies readonly ApplicationStatus[];

export function canTransition<S extends string>(
  table: Record<S, readonly S[]>,
  from: S,
  to: S,
) {
  return table[from].includes(to);
}

// ---------------------------------------------------------------------------
// Schema đầu vào (Zod). Tiền VND gửi dạng chuỗi số nguyên, service đổi BigInt.
// ---------------------------------------------------------------------------

const text = (min: number, max: number) => z.string().trim().min(min).max(max);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => (value.length === 0 ? null : value))
    .nullable()
    .optional();

export const vndAmountSchema = z
  .string()
  .trim()
  .regex(/^\d{1,15}$/, "INVALID_VND_AMOUNT");

export const httpsUrlSchema = z
  .string()
  .trim()
  .max(M02_LIMITS.urlMax)
  .url()
  .refine((value) => value.startsWith("https://"), "HTTPS_REQUIRED");

export const calendarDateSchema = z.string().date();
/** Giờ trong ngày "HH:MM" (24 giờ) theo múi giờ của lớp. */
export const timeOfDaySchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "INVALID_TIME");
export const expectedVersionSchema = z.number().int().min(0);
export const reasonSchema = text(1, M02_LIMITS.reasonMax);

export const courseInputSchema = z.object({
  name: text(M02_LIMITS.nameMin, M02_LIMITS.nameMax),
  description: optionalText(M02_LIMITS.descriptionMax),
});
export const courseUpdateSchema = courseInputSchema.extend({
  expectedVersion: expectedVersionSchema,
});

const classFields = {
  courseId: z.string().min(1),
  name: text(M02_LIMITS.nameMin, M02_LIMITS.nameMax),
  description: optionalText(M02_LIMITS.descriptionMax),
  capacity: z.number().int().min(1).max(100),
  mode: z.enum(lessonModes),
  location: optionalText(M02_LIMITS.locationMax),
  meetingUrl: httpsUrlSchema.nullable().optional(),
  expectedStart: calendarDateSchema.nullable().optional(),
  expectedEnd: calendarDateSchema.nullable().optional(),
  /** Số tiền cho một đơn vị của hình thức (`feePolicy.unit`). */
  baseFee: vndAmountSchema,
  /**
   * Chính sách thu (Q15), kiểm tra bằng `checkFeePolicy`; không gửi thì là
   * trọn khóa. Hình thức của lớp (`feeUnit`) lấy từ `feePolicy.unit`.
   */
  feePolicy: z.unknown().optional(),
  timezone: timezoneSchema,
  plannedWeekdays: z
    .array(z.number().int().min(0).max(6))
    .max(7)
    .default([])
    .transform((days) => [...new Set(days)].sort((a, b) => a - b)),
  plannedStartTime: timeOfDaySchema.nullable().optional(),
  plannedEndTime: timeOfDaySchema.nullable().optional(),
  /**
   * Giờ bắt đầu riêng từng thứ (Q16), khóa "0"–"6" ⊆ `plannedWeekdays`; thời
   * lượng chung = plannedEndTime − plannedStartTime. Rỗng/không gửi = cùng giờ.
   */
  plannedDayTimes: z
    .record(z.string().regex(/^[0-6]$/), timeOfDaySchema)
    .nullable()
    .optional(),
  plannedSessions: z
    .number()
    .int()
    .min(1)
    .max(M02_LIMITS.plannedSessionsMax)
    .nullable()
    .optional(),
};

function refineClass(
  value: {
    mode: LessonMode;
    feePolicy?: unknown;
    meetingUrl?: string | null;
    expectedStart?: string | null;
    expectedEnd?: string | null;
    plannedWeekdays: number[];
    plannedStartTime?: string | null;
    plannedEndTime?: string | null;
    plannedDayTimes?: Record<string, string> | null;
    plannedSessions?: number | null;
  },
  ctx: z.RefinementCtx,
) {
  const dayTimes = Object.entries(value.plannedDayTimes ?? {});
  if (dayTimes.length) {
    const minutes = (time: string) =>
      Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
    const duration =
      value.plannedStartTime && value.plannedEndTime
        ? minutes(value.plannedEndTime) - minutes(value.plannedStartTime)
        : null;
    for (const [day, time] of dayTimes) {
      if (!value.plannedWeekdays.includes(Number(day)))
        ctx.addIssue({
          code: "custom",
          path: ["plannedDayTimes", day],
          message: "DAY_NOT_PLANNED",
        });
      else if (duration === null)
        ctx.addIssue({
          code: "custom",
          path: ["plannedStartTime"],
          message: "PLANNED_TIME_PAIR",
        });
      else if (minutes(time) + duration > 24 * 60)
        ctx.addIssue({
          code: "custom",
          path: ["plannedDayTimes", day],
          message: "END_AFTER_MIDNIGHT",
        });
    }
  }
  if (value.feePolicy !== undefined)
    for (const issue of checkFeePolicy(value.feePolicy).issues)
      ctx.addIssue({
        code: "custom",
        path: ["feePolicy", ...issue.path.split(".")],
        message: `FEE_POLICY_${issue.code}`,
      });
  if (Boolean(value.plannedStartTime) !== Boolean(value.plannedEndTime))
    ctx.addIssue({
      code: "custom",
      path: [value.plannedStartTime ? "plannedEndTime" : "plannedStartTime"],
      message: "PLANNED_TIME_PAIR",
    });
  if (
    value.plannedStartTime &&
    value.plannedEndTime &&
    value.plannedEndTime <= value.plannedStartTime
  )
    ctx.addIssue({
      code: "custom",
      path: ["plannedEndTime"],
      message: "END_BEFORE_START",
    });
  if (value.mode === "IN_PERSON" && value.meetingUrl)
    ctx.addIssue({
      code: "custom",
      path: ["meetingUrl"],
      message: "MEETING_URL_ONLINE_ONLY",
    });
  if (
    value.expectedStart &&
    value.expectedEnd &&
    value.expectedEnd < value.expectedStart
  )
    ctx.addIssue({
      code: "custom",
      path: ["expectedEnd"],
      message: "END_BEFORE_START",
    });
}

/** capacity max 100 là trần SRS; trần thực tế = WorkspaceLimit.studentsPerClass (server). */
/**
 * Chuẩn hóa sau khi refineClass đã qua: chính sách thu + `feeUnit` suy ra, giờ
 * từng ngày rỗng thành null.
 */
function withFeePolicy<T extends { feePolicy?: unknown }>(value: T) {
  const feePolicy =
    value.feePolicy === undefined
      ? defaultFeePolicy("COURSE")
      : checkFeePolicy(value.feePolicy).value!;
  const dayTimes = (
    value as { plannedDayTimes?: Record<string, string> | null }
  ).plannedDayTimes;
  return {
    ...value,
    feePolicy,
    feeUnit: feePolicy.unit,
    plannedDayTimes: dayTimes && Object.keys(dayTimes).length ? dayTimes : null,
  };
}

export const classInputSchema = z
  .object(classFields)
  .superRefine(refineClass)
  .transform(withFeePolicy);
export const classUpdateSchema = z
  .object({ ...classFields, expectedVersion: expectedVersionSchema })
  .omit({ courseId: true, capacity: true })
  .superRefine((value, ctx) => refineClass(value, ctx))
  .transform(withFeePolicy);
export const classCapacitySchema = z.object({
  capacity: z.number().int().min(1).max(100),
  expectedVersion: expectedVersionSchema,
});
export const classChangeCourseSchema = z.object({
  courseId: z.string().min(1),
  expectedVersion: expectedVersionSchema,
});
export const classNoteSchema = z.object({
  body: z.string().max(M02_LIMITS.classNoteMax),
  expectedVersion: expectedVersionSchema,
});
export const classCompleteSchema = z.object({
  completionMode: z.enum(completionModes),
  confirm: z.literal(true),
  expectedVersion: expectedVersionSchema,
});
export const classReopenSchema = z.object({
  membershipIds: z.array(z.string().min(1)).max(100),
  reason: reasonSchema,
  expectedVersion: expectedVersionSchema,
});

export const classListQuerySchema = z.object({
  q: z.string().trim().max(150).optional(),
  status: z.enum(classStatuses).optional(),
  admission: z.enum(["NOT_OPEN", "SCHEDULED", "OPEN", "CLOSED"]).optional(),
  mode: z.enum(lessonModes).optional(),
  courseId: z.string().optional(),
  from: calendarDateSchema.optional(),
  to: calendarDateSchema.optional(),
  includeArchived: z.coerce.boolean().optional(),
  sort: z
    .enum(["createdAt", "name", "expectedStart", "updatedAt"])
    .default("createdAt"),
  order: z.enum(["asc", "desc"]).default("desc"),
  cursor: z.string().optional(),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(M02_LIMITS.pageSizeMax)
    .default(M02_LIMITS.pageSizeDefault),
});

// --- Tuyển sinh ------------------------------------------------------------

export const admissionSettingsSchema = z
  .object({
    admissionStatus: z.enum(admissionStatuses),
    opensAt: z.string().datetime({ offset: true }).nullable(),
    closesAt: z.string().datetime({ offset: true }).nullable(),
    publicEnabled: z.boolean(),
    seatDisplay: z.enum(seatDisplays),
    showFee: z.boolean(),
    expectedVersion: expectedVersionSchema,
  })
  .refine(
    (v) =>
      !v.opensAt || !v.closesAt || new Date(v.closesAt) > new Date(v.opensAt),
    {
      path: ["closesAt"],
      message: "CLOSE_BEFORE_OPEN",
    },
  );

export { optionalApplicationFields } from "./constants";
export type OptionalApplicationField =
  (typeof optionalApplicationFields)[number];

export const admissionFormConfigSchema = z.object({
  schemaVersion: z.literal(1),
  fields: z.record(z.enum(optionalApplicationFields), z.boolean()),
  customQuestions: z
    .array(
      z.object({
        id: z.string().regex(/^q[1-5]$/),
        label: text(1, M02_LIMITS.customQuestionMax),
        required: z.boolean(),
      }),
    )
    .max(M02_LIMITS.customQuestionsMax),
  /** Tùy chọn, không bắt buộc với form version cũ. Hiển thị dạng văn bản thuần. */
  teacherNote: optionalText(M02_LIMITS.formNoteMax).optional(),
});
export type AdmissionFormConfig = z.infer<typeof admissionFormConfigSchema>;

export const defaultAdmissionFormConfig: AdmissionFormConfig = {
  schemaVersion: 1,
  fields: {
    chineseName: true,
    birthDate: false,
    level: true,
    goals: true,
    experience: true,
    availability: true,
    questions: true,
  },
  customQuestions: [],
};

/** Phần chung; trường tùy chọn/câu hỏi được service kiểm tra lại theo form version. */
export const applicationSubmitSchema = z.object({
  formVersionId: z.string().min(1),
  name: personNameSchema,
  email: emailSchema,
  phoneE164: phoneSchema,
  chineseName: optionalText(M02_LIMITS.chineseNameMax),
  birthDate: calendarDateSchema.nullable().optional(),
  level: z.enum(applicationLevels).nullable().optional(),
  goals: optionalText(M02_LIMITS.longAnswerMax),
  experience: optionalText(M02_LIMITS.longAnswerMax),
  availability: optionalText(M02_LIMITS.availabilityMax),
  questions: optionalText(M02_LIMITS.longAnswerMax),
  customAnswers: z
    .record(
      z.string().regex(/^q[1-5]$/),
      z.string().trim().max(M02_LIMITS.customAnswerMax),
    )
    .default({}),
  acceptTerms: z.literal(true),
  marketingConsent: z.boolean().default(false),
  locale: z.enum(["vi", "en", "zh-CN"]).default("vi"),
  /** Honeypot: phải rỗng. */
  website: z.string().max(0).optional(),
});

export const applicationRejectSchema = z.object({
  internalReason: reasonSchema,
  publicReason: optionalText(M02_LIMITS.reasonMax),
  expectedVersion: expectedVersionSchema,
});
export const applicationNoteSchema = z.object({
  privateNote: z.string().max(M02_LIMITS.applicationNoteMax),
  expectedVersion: expectedVersionSchema,
});
export const waitlistReorderSchema = z.object({
  entryId: z.string().min(1),
  afterEntryId: z.string().min(1).nullable(),
  reason: reasonSchema,
});

// --- Lời mời ---------------------------------------------------------------

/**
 * Hình dạng lựa chọn học phí; đúng/sai theo chính sách lớp do service kiểm tra
 * bằng `resolveFeeChoice` (lỗi `FEE_CHOICE_INVALID`).
 */
export const feeChoiceInputSchema = z
  .object({
    plan: z.enum(["FULL", "INSTALLMENTS", "POSTPAID", "PACKAGE"]),
    count: z.number().int().optional(),
    packageIndex: z.number().int().optional(),
  })
  .nullable()
  .optional();

export const invitationIssueSchema = z.object({
  recipients: z
    .array(
      z.object({
        email: emailSchema,
        name: optionalText(M02_LIMITS.applicantNameMax),
      }),
    )
    .min(1)
    .max(M02_LIMITS.bulkInviteMax),
  message: optionalText(M02_LIMITS.invitationMessageMax),
  feeOverride: vndAmountSchema.nullable().optional(),
  feeReason: optionalText(M02_LIMITS.reasonMax),
  /** Lựa chọn học phí của học viên (Q15); kiểm tra theo chính sách của lớp. */
  feeChoice: feeChoiceInputSchema,
  waitlistBypassReason: optionalText(M02_LIMITS.reasonMax),
});
export const invitationRevokeSchema = z.object({ reason: reasonSchema });
export const invitationDeclineSchema = z.object({
  reason: optionalText(M02_LIMITS.declineReasonMax),
});
/**
 * Nhận lời một chạm (quyết định chủ dự án 09/12/2026): bấm "Vào lớp" là đồng ý
 * vào lớp với học phí đã hiện trên lời mời, không còn ô xác nhận riêng.
 * Trường cũ vẫn được nhận để client cũ không lỗi.
 */
export const invitationAcceptSchema = z
  .object({
    confirmFee: z.boolean().optional(),
    acceptTerms: z.boolean().optional(),
  })
  .optional();
/**
 * Giáo viên cấp tài khoản Student (mật khẩu tạm) và thêm vào lớp ngay
 * (ADR 0009, M02 8.11). Thiếu tên thì service lấy phần trước `@`.
 */
export const studentProvisionSchema = z.object({
  recipients: z
    .array(
      z.object({
        email: emailSchema,
        name: optionalText(M02_LIMITS.applicantNameMax),
      }),
    )
    .min(1)
    .max(M02_LIMITS.bulkInviteMax),
  /** Gửi email thông tin đăng nhập riêng cho từng học viên (mặc định bật). */
  sendEmail: z.boolean().default(true),
  feeOverride: vndAmountSchema.nullable().optional(),
  feeReason: optionalText(M02_LIMITS.reasonMax),
  feeChoice: feeChoiceInputSchema,
  waitlistBypassReason: optionalText(M02_LIMITS.reasonMax),
});
export type StudentProvisionInput = z.input<typeof studentProvisionSchema>;
export const credentialReissueSchema = z.object({
  sendEmail: z.boolean().default(true),
});

/** Giáo viên thêm thẳng học viên đã có trong workspace vào lớp. */
export const classMemberAddSchema = z.object({
  studentIds: z
    .array(z.string().min(1).max(64))
    .min(1)
    .max(M02_LIMITS.bulkInviteMax),
  feeOverride: vndAmountSchema.nullable().optional(),
  feeReason: optionalText(M02_LIMITS.reasonMax),
  feeChoice: feeChoiceInputSchema,
  waitlistBypassReason: optionalText(M02_LIMITS.reasonMax),
});
