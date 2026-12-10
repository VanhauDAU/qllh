/**
 * Hằng số và hàm thuần dùng được ở trình duyệt mà KHÔNG kéo theo zod hay
 * zxcvbn. Component client chỉ cần các giá trị này nên import từ
 * `@qllh/domain/client` để giữ bundle nhỏ; barrel `@qllh/domain` vẫn
 * re-export đầy đủ cho phía máy chủ.
 */

export const locales = ["vi", "en", "zh-CN"] as const;
export type Locale = (typeof locales)[number];
export type Theme = "light" | "dark" | "system";
export type Role = "ADMIN" | "TEACHER" | "STUDENT";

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

export const applicationLevels = [
  "BEGINNER",
  "BASIC",
  "HSK1",
  "HSK2",
  "HSK3",
  "HSK4",
  "HSK5",
  "HSK6",
  "ADVANCED",
  "HSK7_9",
  "UNKNOWN",
  "OTHER",
] as const;

/** Trường tùy chọn trong form đăng ký mà giáo viên bật/tắt. */
export const optionalApplicationFields = [
  "chineseName",
  "birthDate",
  "level",
  "goals",
  "experience",
  "availability",
  "questions",
] as const;

/**
 * Hình thức tính học phí của lớp (quyết định chủ dự án 10/12/2026): số tiền là
 * trọn khóa, mỗi tháng, mỗi buổi hoặc mỗi gói nhiều buổi. Lời mời và khoản
 * phải thu chụp lại cùng số tiền.
 */
export const feeUnits = ["COURSE", "MONTH", "SESSION", "PACKAGE"] as const;
export type FeeUnit = (typeof feeUnits)[number];

// Giới hạn cố định M02 theo SRS (không cấu hình được) — đơn vị byte thập phân
export const M02_LIMITS = {
  nameMin: 2,
  nameMax: 150,
  descriptionMax: 5000,
  locationMax: 300,
  urlMax: 2048,
  classNoteMax: 5000,
  classImageBytes: 5_000_000, // STORAGE-012: MB thập phân
  feeMaxDigits: 15,
  feePackageSessionsMax: 200,
  plannedSessionsMax: 500,
  applicantNameMin: 2,
  applicantNameMax: 100,
  chineseNameMax: 50,
  longAnswerMax: 1000,
  availabilityMax: 500,
  customQuestionsMax: 5,
  customQuestionMax: 200,
  /** Lời nhắn của giáo viên hiện ở đầu form đăng ký (ví dụ kênh liên hệ thêm). */
  formNoteMax: 500,
  customAnswerMax: 1000,
  applicationNoteMax: 2000,
  reasonMax: 1000,
  declineReasonMax: 500,
  invitationMessageMax: 1000,
  bulkInviteMax: 20,
  resendCooldownSeconds: 60,
  manualResendMax: 3,
  verifyTokenSeconds: 24 * 60 * 60,
  accessLinkSeconds: 60 * 60,
  applicantSessionSeconds: 30 * 60,
  unverifiedRetentionDays: 7,
  reminderBeforeSeconds: 12 * 60 * 60,
  staleApplicationSeconds: 48 * 60 * 60,
  staleWaitlistDays: 30,
  waitlistPositionGap: 1024n,
  pageSizeDefault: 20,
  pageSizeMax: 100,
} as const;

/** Chuỗi tìm kiếm có/không dấu (LOCALE-003): bỏ dấu tổ hợp, đ → d. */
export function toSearchText(...parts: Array<string | null | undefined>) {
  return parts
    .filter((part): part is string => Boolean(part))
    .join(" ")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/đ/gi, "d")
    .normalize("NFC")
    .trim()
    .replace(/\s+/g, " ")
    .toLocaleLowerCase("vi");
}
