import { randomUUID } from "node:crypto";
import { hashPassword, verifyPassword } from "better-auth/crypto";
import { ZodError } from "zod";
import { db } from "@qllh/database";
import {
  DomainError,
  localePreferenceSchema,
  normalizeEmail,
  phoneSchema,
  timezoneSchema,
} from "@qllh/domain";
import { passwordSchema } from "@qllh/domain/server";
import {
  activateAdminWithHash,
  activateProvisionedTeacher,
  randomOpaqueToken,
  sha256,
  summarizeUserAgent,
  writeAudit,
} from "@qllh/services";
import { getAuth } from "./auth";

export async function getM01Actor(
  requestHeaders: Headers,
  options: {
    admin?: boolean;
    requireAdminTwoFactor?: boolean;
    mutation?: boolean;
    allowDeletionPending?: boolean;
    freshMinutes?: number;
    /** Chỉ màn đăng nhập lần đầu (ADR 0009) được dùng khi còn mật khẩu tạm. */
    allowPasswordChangeRequired?: boolean;
  } = {},
) {
  const auth = getAuth();
  const session = await auth.api.getSession({
    headers: requestHeaders,
  });
  if (!session) throw new DomainError("UNAUTHENTICATED", undefined, 401);
  const user = session.user as typeof session.user & {
    role: "ADMIN" | "TEACHER" | "STUDENT";
    status: string;
    twoFactorEnabled?: boolean;
    mustChangePassword?: boolean;
  };
  if (
    user.status !== "ACTIVE" &&
    !(options.allowDeletionPending && user.status === "DELETION_PENDING")
  )
    throw new DomainError("ACCOUNT_NOT_ACTIVE", undefined, 403);
  if (user.mustChangePassword && !options.allowPasswordChangeRequired)
    throw new DomainError("PASSWORD_CHANGE_REQUIRED", undefined, 403);
  if (options.admin && user.role !== "ADMIN")
    throw new DomainError("FORBIDDEN", undefined, 403);
  if (
    options.requireAdminTwoFactor &&
    user.role === "ADMIN" &&
    !user.twoFactorEnabled
  )
    throw new DomainError("TOTP_SETUP_REQUIRED", undefined, 403);
  if (
    options.freshMinutes &&
    session.session.createdAt <
      new Date(Date.now() - options.freshMinutes * 60 * 1000)
  )
    throw new DomainError("REAUTH_REQUIRED", undefined, 401);
  if (user.role !== "ADMIN") {
    const maintenance = await db.maintenanceState.findUnique({
      where: { id: 1 },
    });
    const active =
      maintenance &&
      (!maintenance.startsAt || maintenance.startsAt <= new Date()) &&
      (!maintenance.endsAt || maintenance.endsAt > new Date());
    if (
      active &&
      (maintenance.mode === "BLOCK_ALL" ||
        (maintenance.mode === "READ_ONLY" && options.mutation))
    )
      throw new DomainError("MAINTENANCE_MODE", undefined, 503);
  }
  return {
    id: user.id,
    role: user.role,
    twoFactorEnabled: user.twoFactorEnabled === true,
    mustChangePassword: user.mustChangePassword === true,
    requestId: requestHeaders.get("x-request-id") ?? randomUUID(),
  };
}

export async function activateTeacher(input: {
  token: string;
  password: string;
  phone: string;
  locale: string;
  timezone: string;
  requestId?: string;
}) {
  const password = passwordSchema.parse(input.password);
  const phoneE164 = phoneSchema.parse(input.phone);
  const locale = localePreferenceSchema.parse(input.locale);
  const timezone = timezoneSchema.parse(input.timezone);
  return activateProvisionedTeacher({
    token: input.token,
    passwordHash: await hashPassword(password),
    phoneE164,
    locale,
    timezone,
    requestId: input.requestId ?? randomUUID(),
  });
}

export async function activateAdmin(input: {
  token: string;
  password: string;
  locale: string;
  timezone: string;
  requestId?: string;
}) {
  const password = passwordSchema.parse(input.password);
  const locale = localePreferenceSchema.parse(input.locale);
  const timezone = timezoneSchema.parse(input.timezone);
  return activateAdminWithHash({
    token: input.token,
    passwordHash: await hashPassword(password),
    locale,
    timezone,
    requestId: input.requestId ?? randomUUID(),
  });
}

export function m01ErrorResponse(error: unknown) {
  if (error instanceof ZodError)
    return Response.json(
      {
        error: {
          code: "VALIDATION_FAILED",
          messageKey: "error.VALIDATION_FAILED",
          details: {
            fields: [
              ...new Set(error.issues.map((issue) => issue.path.join("."))),
            ],
          },
        },
      },
      { status: 400 },
    );
  if (error instanceof DomainError)
    return Response.json(
      {
        error: {
          code: error.code,
          messageKey: `error.${error.code}`,
          details: error.details,
        },
      },
      { status: error.status },
    );
  return Response.json(
    { error: { code: "INTERNAL_ERROR", messageKey: "error.INTERNAL_ERROR" } },
    { status: 500 },
  );
}

async function consumeSessionChallengeLimit(key: string, now = Date.now()) {
  const windowMs = 15 * 60 * 1000;
  await db.$transaction(async (tx) => {
    const row = await tx.rateLimit.findUnique({ where: { key } });
    if (row && now - Number(row.lastRequest) < windowMs && row.count >= 5)
      throw new DomainError("RATE_LIMITED", undefined, 429);
    if (!row || now - Number(row.lastRequest) >= windowMs)
      await tx.rateLimit.upsert({
        where: { key },
        create: {
          id: `m01-${randomUUID()}`,
          key,
          count: 1,
          lastRequest: BigInt(now),
        },
        update: { count: 1, lastRequest: BigInt(now) },
      });
    else
      await tx.rateLimit.update({
        where: { key },
        data: { count: { increment: 1 }, lastRequest: BigInt(now) },
      });
  });
}

export async function createSessionLimitChallenge(input: {
  email: string;
  password: string;
}) {
  const email = normalizeEmail(input.email);
  await consumeSessionChallengeLimit(`m01-session-cap:${sha256(email)}`);
  const user = await db.user.findUnique({
    where: { email },
    include: {
      accounts: { where: { providerId: "credential" }, take: 1 },
      sessions: {
        where: { expiresAt: { gt: new Date() }, revokedAt: null },
        orderBy: { lastActivityAt: "asc" },
      },
    },
  });
  const hash = user?.accounts[0]?.password;
  if (
    !user ||
    user.status !== "ACTIVE" ||
    !hash ||
    !(await verifyPassword({ hash, password: input.password }))
  )
    throw new DomainError("INVALID_CREDENTIALS", undefined, 401);
  if (user.sessions.length < 5)
    throw new DomainError("SESSION_LIMIT_NOT_REACHED", undefined, 409);
  const token = randomOpaqueToken();
  await db.verification.deleteMany({
    where: { identifier: `session-cap:${user.id}` },
  });
  await db.verification.create({
    data: {
      id: randomUUID(),
      identifier: `session-cap:${user.id}`,
      value: sha256(token),
      expiresAt: new Date(Date.now() + 5 * 60 * 1000),
    },
  });
  return {
    challenge: token,
    // Không trả user-agent thô; chỉ thông tin đủ để người dùng nhận ra thiết bị.
    sessions: user.sessions.map((session) => ({
      id: session.id,
      ...summarizeUserAgent(session.userAgent),
      createdAt: session.createdAt,
      lastActivityAt: session.lastActivityAt,
    })),
  };
}

export async function resolveSessionLimitChallenge(input: {
  challenge: string;
  sessionId: string;
  requestId?: string;
}) {
  const grant = await db.verification.findFirst({
    where: {
      identifier: { startsWith: "session-cap:" },
      value: sha256(input.challenge),
      expiresAt: { gt: new Date() },
    },
  });
  if (!grant) throw new DomainError("TOKEN_INVALID_OR_EXPIRED", undefined, 400);
  const userId = grant.identifier.slice("session-cap:".length);
  const result = await db.$transaction(async (tx) => {
    const deleted = await tx.session.deleteMany({
      where: { id: input.sessionId, userId },
    });
    if (!deleted.count)
      throw new DomainError("SESSION_NOT_FOUND", undefined, 404);
    await tx.verification.delete({ where: { id: grant.id } });
    // Cùng hành động với thu hồi ở trang Tài khoản; ngữ cảnh ghi trong after.
    await writeAudit(tx, {
      actorId: userId,
      action: "session.revoked",
      targetType: "Session",
      targetId: input.sessionId,
      after: { context: "session_limit_sign_in" },
      requestId: input.requestId ?? randomUUID(),
    });
    return { revoked: true };
  });
  return result;
}
