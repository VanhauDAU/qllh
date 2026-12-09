/**
 * Lớp mỏng M02 cho route Next.js: actor học viên, IP khách, cookie phiên khách
 * xem đơn và tạo tài khoản Student từ lời mời (băm mật khẩu bằng Better Auth).
 */
import { randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { DomainError } from "@qllh/domain";
import { studentActivationSchema } from "@qllh/domain/server";
import {
  acceptInvitation,
  activateStudentFromInvitation,
  APPLICANT_COOKIE,
  readApplicantSession,
  requireApplicantSession,
} from "@qllh/services";
import { getAuth } from "./auth";
import { getM01Actor } from "./m01";
import { clientIp } from "./sign-in-throttle";

export async function getStudentActor(
  headers: Headers,
  options: { mutation?: boolean } = {},
) {
  const actor = await getM01Actor(headers, options);
  if (actor.role !== "STUDENT")
    throw new DomainError("FORBIDDEN", undefined, 403);
  const session = await getAuth().api.getSession({ headers });
  return {
    id: actor.id,
    role: "STUDENT" as const,
    email: session!.user.email,
    requestId: actor.requestId,
  };
}

/**
 * Chủ thông báo M02: giáo viên hoặc học viên (học viên kèm email tài khoản để
 * kiểm tra lại quyền với lời mời). Admin không có chuông M02.
 */
export async function getNotificationActor(
  headers: Headers,
  options: { mutation?: boolean } = {},
) {
  const actor = await getM01Actor(headers, options);
  if (actor.role === "TEACHER")
    return {
      id: actor.id,
      role: "TEACHER" as const,
      requestId: actor.requestId,
    };
  if (actor.role === "STUDENT") return getStudentActor(headers, options);
  throw new DomainError("FORBIDDEN", undefined, 403);
}

/** Người dùng đăng nhập bất kỳ vai trò (trang lời mời cần biết sai vai trò). */
export async function getOptionalSessionUser(headers: Headers) {
  const session = await getAuth().api.getSession({ headers });
  if (!session) return null;
  const user = session.user as typeof session.user & { role: string };
  return { id: user.id, name: user.name, email: user.email, role: user.role };
}

export function requestId(headers: Headers) {
  return headers.get("x-request-id") ?? randomUUID();
}

export function requestIp(headers: Headers) {
  return clientIp(headers);
}

function cookieValue(headers: Headers, name: string) {
  const raw = headers.get("cookie") ?? "";
  for (const part of raw.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return decodeURIComponent(rest.join("="));
  }
  return undefined;
}

export function applicantSessionFrom(headers: Headers) {
  return requireApplicantSession(cookieValue(headers, APPLICANT_COOKIE));
}

export function hasApplicantSession(headers: Headers) {
  return readApplicantSession(cookieValue(headers, APPLICANT_COOKIE)) !== null;
}

const secureCookie = () =>
  (process.env.BETTER_AUTH_URL ?? "").startsWith("https://") ? "; Secure" : "";

export function applicantCookie(value: string, expiresAt: Date) {
  const maxAge = Math.max(
    0,
    Math.floor((expiresAt.getTime() - Date.now()) / 1000),
  );
  return `${APPLICANT_COOKIE}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secureCookie()}`;
}

export function clearApplicantCookie() {
  return `${APPLICANT_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secureCookie()}`;
}

/**
 * Tạo Student ACTIVE bằng token lời mời rồi vào lớp luôn (quyết định chủ dự án
 * 09/12/2026: không còn bước nhận lời riêng). Vào lớp lỗi (lớp đủ chỗ, cần
 * đồng ý người giám hộ...) thì tài khoản vẫn còn và lời mời vẫn chờ ở "Lớp của
 * tôi" để thử lại.
 */
export async function activateStudent(rawInput: unknown, headers: Headers) {
  const input = studentActivationSchema.parse(rawInput);
  const id = requestId(headers);
  const created = await activateStudentFromInvitation({
    token: input.token,
    name: input.name,
    phoneE164: input.phoneE164,
    passwordHash: await hashPassword(input.password),
    locale: input.locale,
    timezone: input.timezone,
    requestId: id,
  });
  const enrolled = await acceptInvitation(
    {
      id: created.userId,
      role: "STUDENT",
      email: created.email,
      requestId: id,
    },
    created.invitationId,
  ).then(
    (result) => ({ classId: result.classId }),
    () => null,
  );
  return { email: created.email, enrolled: Boolean(enrolled) };
}
