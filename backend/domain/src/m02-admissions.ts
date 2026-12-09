/**
 * Hợp đồng riêng của phần tuyển sinh/lời mời (nhánh feat/m02-admissions).
 */
import { z } from "zod";
import {
  emailSchema,
  passwordSchema,
  phoneSchema,
  personNameSchema,
  timezoneSchema,
} from "./m01";
import { applicationLevels, M02_LIMITS } from "./m02";

/** Phiên bản văn bản người dùng đồng ý (ghi vào ConsentRecord). */
export const M02_POLICY_VERSIONS = {
  admissionTerms: "admission-terms-2026-12",
  privacy: "privacy-2026-12",
  marketing: "marketing-2026-12",
  classEnrolment: "class-enrolment-2026-12",
} as const;

export const accessLinkRequestSchema = z.object({
  slug: z.string().trim().min(1).max(50),
  email: emailSchema,
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^DK\d{3,}$/),
  locale: z.enum(["vi", "en", "zh-CN"]).default("vi"),
});

export const tokenSchema = z.object({ token: z.string().min(20).max(200) });

const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => (value.length === 0 ? null : value))
    .nullable()
    .optional();

/** Trường bổ sung người nộp được sửa (không sửa tên/email/điện thoại). */
export const applicationSupplementSchema = z.object({
  chineseName: optional(M02_LIMITS.chineseNameMax),
  level: z.enum(applicationLevels).nullable().optional(),
  goals: optional(M02_LIMITS.longAnswerMax),
  experience: optional(M02_LIMITS.longAnswerMax),
  availability: optional(M02_LIMITS.availabilityMax),
  questions: optional(M02_LIMITS.longAnswerMax),
  customAnswers: z
    .record(
      z.string().regex(/^q[1-5]$/),
      z.string().trim().max(M02_LIMITS.customAnswerMax),
    )
    .optional(),
  expectedVersion: z.number().int().min(0),
});

export const applicationListQuerySchema = z.object({
  classId: z.string().optional(),
  status: z
    .enum([
      "PENDING",
      "WAITLISTED",
      "INVITED",
      "ENROLLED",
      "REJECTED",
      "WITHDRAWN",
      "EXPIRED",
      "CANCELLED",
    ])
    .optional(),
  q: z.string().trim().max(150).optional(),
  cursor: z.string().optional(),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(M02_LIMITS.pageSizeMax)
    .default(M02_LIMITS.pageSizeDefault),
});

const admissionDate = z.iso.date().optional();
export const admissionOverviewQuerySchema = z
  .object({
    classId: z.string().optional(),
    from: admissionDate,
    to: admissionDate,
  })
  .refine((value) => !value.from || !value.to || value.from <= value.to, {
    path: ["to"],
  });

export const admissionHistoryActions = [
  "m02.invitation.issued",
  "m02.application.rejected",
  "m02.waitlist.joined",
  "m02.application.reopened",
  "m02.invitation.revoked",
  "m02.invitation.reissued",
  "m02.waitlist.reordered",
  "m02.invitation.accepted",
  "m02.invitation.declined",
  "m02.invitation.expired",
  "m02.application.cancelled",
] as const;

export const admissionHistoryQuerySchema =
  admissionOverviewQuerySchema.safeExtend({
    action: z.enum(admissionHistoryActions).optional(),
    cursor: z.string().max(400).optional(),
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(M02_LIMITS.pageSizeMax)
      .default(M02_LIMITS.pageSizeDefault),
  });

export const applicationBulkSchema = z.object({
  action: z.enum(["APPROVE", "WAITLIST", "REJECT"]),
  applicationIds: z.array(z.string().min(1)).min(1).max(50),
  internalReason: z.string().trim().max(M02_LIMITS.reasonMax).optional(),
  publicReason: z.string().trim().max(M02_LIMITS.reasonMax).optional(),
});

export const invitationListQuerySchema = z.object({
  classId: z.string().optional(),
  status: z
    .enum(["PENDING", "ACCEPTED", "DECLINED", "EXPIRED", "REVOKED"])
    .optional(),
  q: z.string().trim().max(150).optional(),
  cursor: z.string().optional(),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(M02_LIMITS.pageSizeMax)
    .default(M02_LIMITS.pageSizeDefault),
});

export const invitationReissueSchema = z.object({
  email: emailSchema,
  name: optional(M02_LIMITS.applicantNameMax),
  reason: z.string().trim().min(1).max(M02_LIMITS.reasonMax),
});

export const studentActivationSchema = z.object({
  token: tokenSchema.shape.token,
  name: personNameSchema,
  phoneE164: phoneSchema,
  password: passwordSchema,
  locale: z.enum(["vi", "en", "zh-CN"]),
  timezone: timezoneSchema,
});

/** Kết quả từng dòng của thao tác hàng loạt (không coi cả lô thành công). */
export const bulkOutcomes = [
  "ISSUED",
  "ADDED",
  "CONSENT_REQUIRED",
  "WAITLISTED",
  "REJECTED",
  "CLASS_FULL",
  "WORKSPACE_STUDENT_LIMIT",
  "WAITLIST_FULL",
  "STATE_CHANGED",
  "INVITATION_PENDING_EXISTS",
  "ALREADY_MEMBER",
  "WAITLIST_BYPASS_REASON_REQUIRED",
  "NOT_FOUND",
  "ERROR",
] as const;
export type BulkOutcome = (typeof bulkOutcomes)[number];
