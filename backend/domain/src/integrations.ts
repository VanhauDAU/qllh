import { z } from "zod";

/**
 * Hợp đồng tích hợp Google Meet giai đoạn 1 (ADR 0008,
 * docs/02-tong-quan/google-meet-thiet-ke-chi-tiet.md mục 8, 11).
 */

/** Mã lỗi mới (envelope M01). Dùng lại WORKSPACE_LOCKED, IDEMPOTENCY_CONFLICT… */
export const integrationErrorCodes = [
  "GOOGLE_NOT_CONFIGURED",
  "GOOGLE_NOT_CONNECTED",
  "GOOGLE_RECONNECT_REQUIRED",
  "GOOGLE_SCOPE_MISSING",
  "GOOGLE_STATE_INVALID",
  "GOOGLE_MEET_NOT_ALLOWED",
  "GOOGLE_RATE_LIMITED",
  "GOOGLE_UNAVAILABLE",
  "GOOGLE_CONNECT_FAILED",
  "MEETING_LINK_EXISTS",
  "LESSON_NOT_ONLINE",
  "GOOGLE_CONNECT_CANCELLED",
] as const;
export type IntegrationErrorCode = (typeof integrationErrorCodes)[number];

/** Phạm vi quyền tối thiểu (GM-D03). */
export const GOOGLE_MEET_SCOPE =
  "https://www.googleapis.com/auth/meetings.space.created";
export const GOOGLE_INTEGRATION_SCOPES = [
  "openid",
  "email",
  GOOGLE_MEET_SCOPE,
] as const;

/** Cấu hình Admin (registry m01/admin.ts). */
export const INTEGRATION_SETTING_DEFAULTS = {
  "integrations.google_meet_enabled": false,
  "integrations.meet_create_per_hour": 30,
} as const;
export const INTEGRATION_MEET_PER_HOUR_BOUNDS = [1, 200] as const;

/**
 * `returnTo` chỉ nhận đường dẫn nội bộ của cổng giáo viên (mục 10): bắt đầu
 * bằng `/giaovien`, không có `//`, `\`, ký tự điều khiển hay scheme.
 */
export function isSafeReturnTo(value: string) {
  if (value.length > 300) return false;
  if (!/^\/giaovien(?:[/?#]|$)/.test(value)) return false;
  if (value.includes("//") || value.includes("\\")) return false;
  for (const char of value) {
    const code = char.charCodeAt(0);
    if (code < 0x20 || code === 0x7f) return false;
  }
  return true;
}

export const integrationConnectSchema = z.object({
  returnTo: z
    .string()
    .trim()
    .refine(isSafeReturnTo, "RETURN_TO_INVALID")
    .default("/giaovien/workspace?tab=integrations"),
  /** Cửa sổ bật lên: callback trả trang nhỏ tự đóng thay vì chuyển trang. */
  popup: z.boolean().default(false),
});

/** `{version, replace?}` của POST …/meet-link (mục 8). */
export const meetLinkCommandSchema = z.object({
  version: z.number().int().min(0),
  replace: z.boolean().default(false),
});

/** Link phòng Meet do Google trả về: https://meet.google.com/…, ≤ 2.048 ký tự. */
export function isGoogleMeetUri(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 2048) return false;
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      url.hostname === "meet.google.com" &&
      url.pathname.length > 1 &&
      !url.username &&
      !url.password
    );
  } catch {
    return false;
  }
}

/** Tên phòng dạng `spaces/…` (không phải link, không đủ để vào họp). */
export function isMeetSpaceName(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length <= 200 &&
    /^spaces\/[A-Za-z0-9_-]+$/.test(value)
  );
}
