import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import {
  APIError,
  createAuthMiddleware,
  getAuthoritativeSessionFromCtx,
} from "better-auth/api";
import { hashPassword, verifyPassword } from "better-auth/crypto";
import { twoFactor } from "better-auth/plugins";
import { db } from "@qllh/database";
import { M01_LIMITS, normalizeEmail } from "@qllh/domain";
import { passwordWeakReason } from "@qllh/domain/server";
import { enqueueMail } from "@qllh/services";
import {
  checkSignInAllowed,
  clearSignInFailures,
  clientIp,
  recordSignInFailure,
} from "./sign-in-throttle";
// Adapter foundation only; onboarding, invitations and portals belong to later phases.
function configureAuth() {
  if (!process.env.BETTER_AUTH_SECRET)
    throw new Error("BETTER_AUTH_SECRET is required at runtime");
  return betterAuth({
    database: prismaAdapter(db, { provider: "postgresql", transaction: true }),
    baseURL: process.env.BETTER_AUTH_URL ?? "http://localhost:3000",
    secret: process.env.BETTER_AUTH_SECRET,
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      minPasswordLength: 12,
      maxPasswordLength: 24,
      requireEmailVerification: true,
      resetPasswordTokenExpiresIn: M01_LIMITS.passwordResetSeconds,
      revokeSessionsOnPasswordReset: true,
      onPasswordReset: async ({ user }) => {
        await enqueueMail({
          to: user.email,
          subject: "QLLH · Mật khẩu đã được đặt lại / 密码已重置",
          text: "Mật khẩu của bạn vừa được đặt lại. / 您的密码刚刚被重置。",
        });
      },
      password: {
        hash: async (password) => {
          const reason = passwordWeakReason(password);
          if (reason)
            throw APIError.from("BAD_REQUEST", {
              code: reason,
              message: "Password does not meet the security policy",
            });
          return hashPassword(password);
        },
        verify: ({ hash, password }) => verifyPassword({ hash, password }),
      },
      sendResetPassword: async ({ user, url }) => {
        await enqueueMail({
          to: user.email,
          subject: "QLLH · Đặt lại mật khẩu / 重置密码",
          text: `Đặt lại mật khẩu / 重置密码: ${url}`,
        });
      },
    },
    emailVerification: {
      expiresIn: M01_LIMITS.emailVerificationSeconds,
      sendVerificationEmail: async ({ user, url }) => {
        await enqueueMail({
          to: user.email,
          subject: "QLLH · Xác minh email / 验证邮箱",
          text: `Xác minh email / 验证邮箱: ${url}`,
        });
      },
    },
    user: {
      validateUserInfo: async ({ user, source }) => {
        if (source.action === "create-user")
          return {
            error: "PROVISIONING_REQUIRED",
            errorDescription: "Account provisioning is required",
          };
        const id = typeof user.id === "string" ? user.id : undefined;
        const email =
          typeof user.email === "string"
            ? normalizeEmail(user.email)
            : undefined;
        const existing = id
          ? await db.user.findUnique({ where: { id } })
          : email
            ? await db.user.findUnique({ where: { email } })
            : null;
        if (!existing || existing.status !== "ACTIVE")
          return {
            error: "ACCOUNT_NOT_ACTIVE",
            errorDescription: "Account is not active",
          };
      },
      changeEmail: {
        enabled: true,
        updateEmailWithoutVerification: false,
        sendChangeEmailConfirmation: async ({ user, newEmail, url }) => {
          await Promise.all([
            enqueueMail({
              to: user.email,
              subject: "QLLH · Yêu cầu đổi email / 更改邮箱",
              text: `Email mới / 新邮箱: ${newEmail}`,
            }),
            enqueueMail({
              to: newEmail,
              subject: "QLLH · Xác minh email mới / 验证新邮箱",
              text: `Xác minh / 验证: ${url}`,
            }),
          ]);
        },
      },
      additionalFields: {
        role: {
          type: ["ADMIN", "TEACHER", "STUDENT"],
          defaultValue: "STUDENT",
          input: false,
        },
        status: {
          type: [
            "PENDING_ACTIVATION",
            "ACTIVE",
            "LOCKED",
            "DELETION_PENDING",
            "DELETED",
          ],
          defaultValue: "PENDING_ACTIVATION",
          input: false,
        },
        phoneE164: { type: "string", required: false, input: false },
        credentialVersion: {
          type: "number",
          defaultValue: 1,
          input: false,
        },
      },
    },
    session: {
      expiresIn: M01_LIMITS.rememberedSessionSeconds,
      cookieCache: { enabled: false },
      additionalFields: {
        credentialVersion: {
          type: "number",
          defaultValue: 1,
          input: false,
        },
        lastActivityAt: {
          type: "date",
          required: false,
          input: false,
        },
        revokedAt: { type: "date", required: false, input: false },
        revokedReason: { type: "string", required: false, input: false },
      },
    },
    socialProviders:
      process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
        ? {
            google: {
              clientId: process.env.GOOGLE_CLIENT_ID,
              clientSecret: process.env.GOOGLE_CLIENT_SECRET,
              disableImplicitSignUp: true,
              requireEmailVerification: true,
            },
          }
        : undefined,
    plugins: [
      twoFactor({
        issuer: "QLLH",
        twoFactorCookieMaxAge: 10 * 60,
        trustDeviceMaxAge: 0,
        accountLockout: {
          enabled: true,
          maxFailedAttempts: 5,
          durationSeconds: 15 * 60,
        },
      }),
    ],
    databaseHooks: {
      user: {
        create: {
          before: async (user) => ({
            data: {
              ...user,
              email: normalizeEmail(user.email),
            },
          }),
        },
        update: {
          before: async (user) =>
            typeof user.email === "string"
              ? { data: { ...user, email: normalizeEmail(user.email) } }
              : undefined,
        },
      },
      session: {
        create: {
          before: async (session) => {
            const user = await db.user.findUnique({
              where: { id: session.userId },
              select: {
                status: true,
                emailVerified: true,
                credentialVersion: true,
              },
            });
            if (!user || user.status !== "ACTIVE" || !user.emailVerified)
              throw APIError.from("FORBIDDEN", {
                code: "ACCOUNT_NOT_ACTIVE",
                message: "Account is not active",
              });
            const activeSessions = await db.session.count({
              where: {
                userId: session.userId,
                expiresAt: { gt: new Date() },
                revokedAt: null,
              },
            });
            if (activeSessions >= M01_LIMITS.sessionsPerUser)
              throw APIError.from("FORBIDDEN", {
                code: "SESSION_LIMIT_REACHED",
                message: "Revoke an existing session before signing in",
              });
            const requestedSeconds = Math.max(
              0,
              Math.round((session.expiresAt.getTime() - Date.now()) / 1000),
            );
            const expiresIn =
              requestedSeconds < 2 * 24 * 60 * 60
                ? M01_LIMITS.sessionSeconds
                : M01_LIMITS.rememberedSessionSeconds;
            return {
              data: {
                ...session,
                expiresAt: new Date(Date.now() + expiresIn * 1000),
                credentialVersion: user.credentialVersion,
                lastActivityAt: new Date(),
              },
            };
          },
        },
        update: {
          before: async (session) => ({
            data: { ...session, lastActivityAt: new Date() },
          }),
        },
      },
    },
    hooks: {
      before: createAuthMiddleware(async (context) => {
        if (context.path === "/sign-in/email") {
          const email = String(
            (context.body as { email?: unknown } | undefined)?.email ?? "",
          );
          const blocked = await checkSignInAllowed(
            email,
            clientIp(context.request?.headers ?? context.headers),
          );
          if (blocked)
            throw APIError.from("TOO_MANY_REQUESTS", {
              code: "SIGN_IN_TEMPORARILY_LOCKED",
              message: "Too many failed sign-in attempts",
            });
        }
        if (
          context.path === "/two-factor/enable" ||
          context.path === "/two-factor/disable" ||
          context.path === "/two-factor/generate-backup-codes"
        ) {
          const session = await getAuthoritativeSessionFromCtx(context);
          if (
            (session?.user as { role?: string } | undefined)?.role !== "ADMIN"
          )
            throw APIError.from("FORBIDDEN", {
              code: "ADMIN_TOTP_ONLY",
              message: "Two-factor authentication is limited to Admin in V1",
            });
        }
        if (
          (context.path === "/two-factor/verify-totp" ||
            context.path === "/two-factor/verify-backup-code") &&
          (context.body as { trustDevice?: boolean } | undefined)?.trustDevice
        )
          throw APIError.from("BAD_REQUEST", {
            code: "TRUSTED_DEVICE_DISABLED",
            message: "Trusted devices are disabled in V1",
          });
      }),
      after: createAuthMiddleware(async (context) => {
        const path = context.path ?? "";
        if (path === "/sign-in/email") {
          const email = String(
            (context.body as { email?: unknown } | undefined)?.email ?? "",
          );
          const returned = context.context.returned;
          // Chỉ sai email/mật khẩu mới bị tính; lỗi khác (tài khoản bị khóa,
          // giới hạn phiên…) không cộng dồn.
          if (returned instanceof APIError) {
            if (
              (returned.body as { code?: string } | undefined)?.code ===
              "INVALID_EMAIL_OR_PASSWORD"
            )
              await recordSignInFailure(
                email,
                clientIp(context.request?.headers ?? context.headers),
              );
          } else await clearSignInFailures(email);
        }
        const interesting = new Set([
          "/sign-in/email",
          "/callback/google",
          "/change-password",
          "/link-social",
          "/unlink-account",
          "/two-factor/enable",
          "/two-factor/disable",
        ]);
        if (!interesting.has(path)) return;
        const current =
          context.context.newSession ??
          (await getAuthoritativeSessionFromCtx(context));
        if (!current?.user?.email) return;
        if (path === "/sign-in/email" || path === "/callback/google") {
          const agent = current.session.userAgent;
          const matching = await db.session.count({
            where: {
              userId: current.user.id,
              userAgent: agent,
              id: { not: current.session.id },
            },
          });
          if (matching > 0) return;
        }
        const labels: Record<string, string> = {
          "/sign-in/email": "Thiết bị mới đăng nhập / 新设备登录",
          "/callback/google":
            "Thiết bị mới đăng nhập Google / 新设备通过 Google 登录",
          "/change-password": "Mật khẩu đã thay đổi / 密码已更改",
          "/link-social": "Google đã được liên kết / Google 已关联",
          "/unlink-account": "Tài khoản liên kết đã được gỡ / 关联账号已移除",
          "/two-factor/enable": "TOTP đã được bật / TOTP 已启用",
          "/two-factor/disable": "TOTP đã bị tắt / TOTP 已停用",
        };
        await enqueueMail({
          to: current.user.email,
          subject: `QLLH · ${labels[path] ?? "Cảnh báo bảo mật / 安全提醒"}`,
          text: labels[path] ?? "Cảnh báo bảo mật / 安全提醒",
        });
      }),
    },
    rateLimit: {
      enabled: true,
      storage: "database",
      modelName: "rateLimit",
      customRules: {
        // Chỉ chặn dội request; giới hạn lần sai nằm ở sign-in-throttle.ts.
        "/sign-in/email": {
          window: M01_LIMITS.signInWindowSeconds,
          max: M01_LIMITS.signInIpRequests,
        },
        "/send-verification-email": {
          window: 60 * 60,
          max: M01_LIMITS.resendPerHour,
        },
        "/request-password-reset": {
          window: 60 * 60,
          max: M01_LIMITS.resendPerHour,
        },
      },
    },
  });
}
let instance: ReturnType<typeof configureAuth> | undefined;
export function getAuth() {
  return (instance ??= configureAuth());
}
