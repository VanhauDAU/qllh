import { z } from "zod";
import { zxcvbn, zxcvbnOptions } from "@zxcvbn-ts/core";
import * as common from "@zxcvbn-ts/language-common";

zxcvbnOptions.setOptions({
  dictionary: common.dictionary,
  graphs: common.adjacencyGraphs,
});

export const roles = ["ADMIN", "TEACHER", "STUDENT"] as const;
export const userStatuses = [
  "PENDING_ACTIVATION",
  "ACTIVE",
  "LOCKED",
  "DELETION_PENDING",
  "DELETED",
] as const;
export const workspaceStatuses = [
  "ACTIVE",
  "LOCKED",
  "CLOSURE_PENDING",
  "ARCHIVED",
] as const;

export type M01Role = (typeof roles)[number];
export type M01UserStatus = (typeof userStatuses)[number];
export type M01WorkspaceStatus = (typeof workspaceStatuses)[number];

export const M01_LIMITS = {
  passwordMin: 12,
  passwordMax: 24,
  sessionsPerUser: 5,
  sessionSeconds: 7 * 24 * 60 * 60,
  rememberedSessionSeconds: 30 * 24 * 60 * 60,
  activationSeconds: 72 * 60 * 60,
  emailVerificationSeconds: 24 * 60 * 60,
  emailChangeSeconds: 30 * 60,
  passwordResetSeconds: 30 * 60,
  resendCooldownSeconds: 60,
  resendPerHour: 5,
  resendPerDay: 10,
  /** Lần SAI tối đa mỗi tài khoản trong cửa sổ (AT-003). */
  signInFailures: 5,
  signInWindowSeconds: 15 * 60,
  /** Lần SAI tối đa mỗi IP: cao để cả lớp dùng chung mạng (quyết định 09/12/2026). */
  signInIpFailures: 50,
  /** Chặn dội request đăng nhập (đúng lẫn sai) từ một IP. */
  signInIpRequests: 300,
  // STORAGE-012: đơn vị thập phân, 1 MB = 1.000.000 byte, 1 GB = 1.000.000.000 byte.
  workspaceStorageBytes: 5_000_000_000n,
  avatarBytes: 5_000_000,
  supportImageBytes: 5_000_000,
  supportImagesPerRequest: 5,
  slugRedirectDays: 90,
  slugChangeCooldownDays: 30,
  deletionWaitDays: 30,
} as const;

const controlCharacter = /[\p{Cc}\p{Cf}]/u;
const commonPasswords = new Set([
  "123456789012",
  "password1234",
  "qwertyuiop12",
  "admin123456",
  "letmein12345",
  "iloveyou1234",
]);

export function normalizeEmail(value: string) {
  return value.trim().toLocaleLowerCase("en-US");
}

export function normalizePhone(value: string, defaultCountryCode = "+84") {
  const compact = value.replace(/[\s().-]/g, "");
  if (compact.startsWith("+")) return compact;
  if (compact.startsWith("0"))
    return `${defaultCountryCode}${compact.slice(1)}`;
  return `${defaultCountryCode}${compact}`;
}

export function passwordLength(value: string) {
  return Array.from(value).length;
}

export function passwordWeakReason(
  password: string,
  identity?: { email?: string; name?: string },
) {
  const length = passwordLength(password);
  if (length < M01_LIMITS.passwordMin) return "PASSWORD_TOO_SHORT";
  if (length > M01_LIMITS.passwordMax) return "PASSWORD_TOO_LONG";
  const folded = password.toLocaleLowerCase("en-US");
  if (commonPasswords.has(folded)) return "PASSWORD_TOO_COMMON";
  const emailLocal = identity?.email
    ? normalizeEmail(identity.email).split("@")[0]
    : undefined;
  if (emailLocal && emailLocal.length >= 4 && folded.includes(emailLocal))
    return "PASSWORD_CONTAINS_EMAIL";
  const name = identity?.name
    ?.normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/\s+/g, "")
    .toLocaleLowerCase("en-US");
  if (name && name.length >= 4 && folded.includes(name))
    return "PASSWORD_CONTAINS_NAME";
  if (zxcvbn(password, [identity?.email ?? "", identity?.name ?? ""]).score < 2)
    return "PASSWORD_TOO_WEAK";
  return null;
}

export const emailSchema = z
  .string()
  .trim()
  .max(254)
  .pipe(z.email())
  .transform(normalizeEmail);

export const phoneSchema = z
  .string()
  .trim()
  .transform((value) => normalizePhone(value))
  .pipe(z.string().regex(/^\+[1-9][0-9]{7,14}$/));

export const personNameSchema = z
  .string()
  .trim()
  .min(2)
  .max(100)
  .refine((value) => !controlCharacter.test(value), "NAME_CONTROL_CHARACTER");

export const passwordSchema = z.string().superRefine((value, context) => {
  const reason = passwordWeakReason(value);
  if (reason) context.addIssue({ code: "custom", message: reason, path: [] });
});

export const localeValues = ["vi", "en", "zh-CN"] as const;
export const localePreferenceSchema = z.enum(localeValues);
export const themePreferenceSchema = z.enum(["LIGHT", "DARK", "SYSTEM"]);

export const timezoneSchema = z
  .string()
  .min(1)
  .max(64)
  .refine((value) => {
    try {
      new Intl.DateTimeFormat("en", { timeZone: value }).format();
      return true;
    } catch {
      return false;
    }
  }, "INVALID_IANA_TIMEZONE");

export const profileInputSchema = z.object({
  name: personNameSchema,
  phoneE164: phoneSchema,
  chineseName: z.string().trim().max(50).optional().nullable(),
  birthDate: z
    .string()
    .date()
    .refine((value) => new Date(`${value}T00:00:00Z`) <= new Date(), {
      message: "BIRTH_DATE_IN_FUTURE",
    })
    .optional()
    .nullable(),
  bio: z.string().trim().max(2000).optional().nullable(),
  locale: localePreferenceSchema,
  timezone: timezoneSchema,
  theme: themePreferenceSchema,
});

export const reservedWorkspaceSlugs = new Set([
  "admin",
  "api",
  "app",
  "auth",
  "health",
  "login",
  "logout",
  "register",
  "support",
  "www",
]);

export const workspaceSlugSchema = z
  .string()
  .trim()
  .transform((value) => value.toLocaleLowerCase("en-US"))
  .pipe(
    z
      .string()
      .min(3)
      .max(50)
      .regex(/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/),
  )
  .refine((value) => !reservedWorkspaceSlugs.has(value), "SLUG_RESERVED");

export const provisionTeacherSchema = z.object({
  name: personNameSchema,
  email: emailSchema,
  phoneE164: phoneSchema,
  workspaceName: z.string().trim().min(2).max(100),
  workspaceSlug: workspaceSlugSchema,
  storageBytes: z.coerce
    .bigint()
    .min(M01_LIMITS.workspaceStorageBytes)
    .default(M01_LIMITS.workspaceStorageBytes),
});

export const teacherReferralSchema = z.object({
  name: personNameSchema,
  email: emailSchema,
  phoneE164: phoneSchema,
  workspaceName: z.string().trim().min(2).max(100),
});

export const accountLockSchema = z.object({
  userId: z.string().min(1),
  kind: z.string().trim().min(2).max(50),
  reason: z.string().trim().min(3).max(1000),
  expiresAt: z.coerce.date().optional().nullable(),
});

export const quotaChangeSchema = z.object({
  workspaceId: z.string().min(1),
  storageBytes: z.coerce.bigint().min(0n),
  courseLimit: z.coerce.number().int().min(1).max(1000).optional(),
  classLimit: z.coerce.number().int().min(1).max(500).optional(),
  studentsPerClass: z.coerce.number().int().min(1).max(1000).optional(),
  activeStudentLimit: z.coerce.number().int().min(1).max(5000).optional(),
  expectedVersion: z.coerce.number().int().positive(),
  reason: z.string().trim().min(3).max(1000),
});

export const workspaceProfileSchema = z.object({
  name: z.string().trim().min(2).max(100),
  shortDescription: z.string().trim().max(500).optional().nullable(),
  introduction: z.string().trim().max(10000).optional().nullable(),
  contactEmail: emailSchema.optional().nullable(),
  contactPhone: phoneSchema.optional().nullable(),
  address: z.string().trim().max(300).optional().nullable(),
  socialLinks: z
    .array(z.url({ protocol: /^https$/ }))
    .max(10)
    .default([]),
  brandColor: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional()
    .nullable(),
});

/** Màu chủ đạo của cổng giáo viên; null = dùng tông Bạc hà mặc định. */
export const workspaceThemeSchema = z.object({
  brandColor: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .transform((value) => value.toLowerCase())
    .nullable(),
});

export const avatarUploadSchema = z
  .object({
    originalName: z.string().trim().min(1).max(255),
    extension: z.enum(["jpg", "jpeg", "png", "webp"]),
    declaredMime: z.enum(["image/jpeg", "image/png", "image/webp"]),
    bytes: z.coerce.number().int().positive().max(M01_LIMITS.avatarBytes),
  })
  .superRefine((value, context) => {
    const expected =
      value.extension === "jpg" || value.extension === "jpeg"
        ? "image/jpeg"
        : `image/${value.extension}`;
    if (value.declaredMime !== expected)
      context.addIssue({ code: "custom", message: "MIME_EXTENSION_MISMATCH" });
    const actualExtension = value.originalName.split(".").pop()?.toLowerCase();
    if (actualExtension !== value.extension)
      context.addIssue({ code: "custom", message: "FILE_EXTENSION_MISMATCH" });
  });

export const supportRequestSchema = z.object({
  subject: z.string().trim().min(3).max(200),
  content: z.string().trim().min(3).max(10000),
  mediaAssetIds: z
    .array(z.string().min(1))
    .max(M01_LIMITS.supportImagesPerRequest),
});

export const teacherPublicProfileDraftSchema = z.object({
  introduction: z.string().trim().max(2000).optional().nullable(),
  experience: z.string().trim().max(5000).optional().nullable(),
  credentials: z.array(z.string().trim().min(1).max(200)).max(20).default([]),
  specialties: z.array(z.string().trim().min(1).max(100)).max(20).default([]),
  teachingLanguages: z
    .array(z.string().trim().min(1).max(50))
    .max(20)
    .default([]),
  publicContact: z
    .object({
      email: z.boolean().default(false),
      phone: z.boolean().default(false),
      social: z.boolean().default(false),
    })
    .default({ email: false, phone: false, social: false }),
});

export const roleChangeSchema = z
  .object({
    userId: z.string().min(1),
    fromRole: z.enum(["TEACHER", "STUDENT"]),
    toRole: z.enum(["TEACHER", "STUDENT"]),
    reason: z.string().trim().min(3).max(1000),
  })
  .refine((value) => value.fromRole !== value.toRole, "ROLE_UNCHANGED");

export function canTransitionUserStatus(
  from: M01UserStatus,
  to: M01UserStatus,
) {
  const transitions: Record<M01UserStatus, readonly M01UserStatus[]> = {
    PENDING_ACTIVATION: ["ACTIVE", "DELETED"],
    ACTIVE: ["LOCKED", "DELETION_PENDING"],
    LOCKED: ["ACTIVE", "DELETION_PENDING"],
    DELETION_PENDING: ["ACTIVE", "LOCKED", "DELETED"],
    DELETED: [],
  };
  return transitions[from].includes(to);
}

export function quotaState(ready: bigint, reserved: bigint, limit: bigint) {
  const used = ready + reserved;
  if (limit === 0n || used >= limit) return "FULL" as const;
  const percent = Number((used * 10000n) / limit) / 100;
  if (percent >= 90) return "WARNING_90" as const;
  if (percent >= 80) return "WARNING_80" as const;
  return "OK" as const;
}

export class DomainError extends Error {
  constructor(
    public readonly code: string,
    message = code,
    public readonly status = 400,
    public readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "DomainError";
  }
}
