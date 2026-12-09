/**
 * Giới hạn tần suất (HMAC, không lưu email/IP thô), token liên kết email và
 * phiên khách xem đơn (Q08: 30 phút, chỉ một đơn).
 */
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { db } from "@qllh/database";
import { DomainError, M02_LIMITS } from "@qllh/domain";
import { randomOpaqueToken, sha256 } from "../../m01/shared";

function secret() {
  const value = process.env.BETTER_AUTH_SECRET;
  if (!value) throw new Error("BETTER_AUTH_SECRET is required");
  return value;
}

export function hmac(value: string) {
  return createHmac("sha256", secret())
    .update(value)
    .digest("hex")
    .slice(0, 40);
}

/** Đếm theo cửa sổ cố định trong bảng RateLimit của M01; vượt → RATE_LIMITED. */
export async function consumeRateLimit(
  key: string,
  limit: number,
  windowSeconds: number,
  now = Date.now(),
) {
  const windowMs = windowSeconds * 1000;
  await db.$transaction(async (tx) => {
    const row = await tx.rateLimit.findUnique({ where: { key } });
    const fresh = !row || now - Number(row.lastRequest) >= windowMs;
    if (!fresh && row.count >= limit)
      throw new DomainError("RATE_LIMITED", undefined, 429);
    if (fresh)
      await tx.rateLimit.upsert({
        where: { key },
        create: {
          id: `m02-${randomUUID()}`,
          key,
          count: 1,
          lastRequest: BigInt(now),
        },
        update: { count: 1, lastRequest: BigInt(now) },
      });
    else
      await tx.rateLimit.update({
        where: { key },
        data: { count: { increment: 1 } },
      });
  });
}

export const rateKeys = {
  email: (email: string) => `m02-app-email:${hmac(email)}`,
  ip: (ip: string) => `m02-app-ip:${hmac(ip)}`,
  workspace: (workspaceId: string) => `m02-app-ws:${workspaceId}`,
  access: (email: string) => `m02-access:${hmac(email)}`,
  invitationLink: (invitationId: string) => `m02-invite-link:${invitationId}`,
};

/** Token mới (256 bit) và hash lưu DB. Token thô chỉ đi vào email. */
export function newToken() {
  const token = randomOpaqueToken(32);
  return { token, hash: sha256(token) };
}

export function hashToken(token: string) {
  return sha256(token);
}

// --- Phiên khách xem đơn ----------------------------------------------------

export type ApplicantSession = {
  applicationId: string;
  workspaceId: string;
  exp: number;
};

export const APPLICANT_COOKIE = "qllh_applicant";

export function signApplicantSession(
  input: Omit<ApplicantSession, "exp">,
  now = Date.now(),
) {
  const payload: ApplicantSession = {
    ...input,
    exp: now + M02_LIMITS.applicantSessionSeconds * 1000,
  };
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return { value: `${body}.${sign(body)}`, expiresAt: new Date(payload.exp) };
}

function sign(body: string) {
  return createHmac("sha256", secret())
    .update(`applicant:${body}`)
    .digest("base64url");
}

export function readApplicantSession(
  value: string | undefined,
  now = Date.now(),
) {
  if (!value) return null;
  const [body, signature] = value.split(".");
  if (!body || !signature) return null;
  const expected = Buffer.from(sign(body));
  const actual = Buffer.from(signature);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual))
    return null;
  try {
    const payload = JSON.parse(
      Buffer.from(body, "base64url").toString(),
    ) as ApplicantSession;
    if (
      typeof payload.applicationId !== "string" ||
      typeof payload.workspaceId !== "string"
    )
      return null;
    return payload.exp > now ? payload : null;
  } catch {
    return null;
  }
}

export function requireApplicantSession(value: string | undefined) {
  const session = readApplicantSession(value);
  if (!session) throw new DomainError("UNAUTHENTICATED", undefined, 401);
  return session;
}
