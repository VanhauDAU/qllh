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
import { passwordWeakReason, portalSubdomains } from "@qllh/domain/server";
import {
  consumeStudentCredentials,
  enqueueMail,
  shouldSendSecurityAlert,
  summarizeUserAgent,
} from "@qllh/services";

/** Thiết bị dạng "Chrome · macOS"; không đưa user-agent thô vào email. */
function deviceText(userAgent: string | null) {
  const { browser, operatingSystem } = summarizeUserAgent(userAgent);
  return browser === "Unknown" ? "—" : `${browser} · ${operatingSystem}`;
}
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
  const domains = portalSubdomains();
  return betterAuth({
    database: prismaAdapter(db, { provider: "postgresql", transaction: true }),
    baseURL: process.env.BETTER_AUTH_URL ?? "http://localhost:3000",
    secret: process.env.BETTER_AUTH_SECRET,
    ...(domains && {
      trustedOrigins: Object.values(domains.portals),
      advanced: {
        // Tên riêng để cookie host-only cũ không che phiên chia sẻ mới.
        cookiePrefix: "qllh-portals",
        crossSubDomainCookies: { enabled: true, domain: domains.cookieDomain },
      },
    }),
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      minPasswordLength: 12,
      maxPasswordLength: 24,
      requireEmailVerification: true,
      resetPasswordTokenExpiresIn: M01_LIMITS.passwordResetSeconds,
      revokeSessionsOnPasswordReset: true,
      onPasswordReset: async ({ user }) => {
        // ADR 0009: học viên tự đặt mật khẩu thì mật khẩu tạm hết hiệu lực.
        // Chưa có số điện thoại thì vẫn giữ cờ để bổ sung ở trang lần đầu.
        await db.user.updateMany({
          where: {
            id: user.id,
            mustChangePassword: true,
            phoneE164: { not: null },
          },
          data: { mustChangePassword: false },
        });
        await consumeStudentCredentials(db, user.id);
        await enqueueMail({
          to: user.email,
          recipientName: user.name || undefined,
          subject: "QLLH · Mật khẩu đã được đặt lại / 密码已重置",
          text: [
            "Mật khẩu tài khoản của bạn vừa được đặt lại thành công. / 您的账号密码已成功重置。",
            "Nếu không phải bạn thực hiện, hãy liên hệ quản trị viên ngay để khóa tài khoản. / 如非本人操作，请立即联系管理员锁定账号。",
          ].join("\n\n"),
          securityNote: true,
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
        // Admin dùng quy trình break-glass riêng. Vẫn trả cùng phản hồi như
        // mọi email khác để không lộ tài khoản nào là Admin.
        if ((user as { role?: string }).role === "ADMIN") return;
        await enqueueMail({
          to: user.email,
          recipientName: user.name || undefined,
          subject: "QLLH · Đặt lại mật khẩu / 重置密码",
          text: [
            "Chúng tôi nhận được yêu cầu đặt lại mật khẩu cho tài khoản của bạn. / 我们收到了重置您账号密码的请求。",
            `Đặt lại mật khẩu / 重置密码: ${url}`,
            "Liên kết chỉ dùng được một lần và sẽ sớm hết hạn. / 链接仅可使用一次，并将很快失效。",
          ].join("\n\n"),
          securityNote: true,
        });
      },
    },
    emailVerification: {
      expiresIn: M01_LIMITS.emailVerificationSeconds,
      sendVerificationEmail: async ({ user, url }) => {
        await enqueueMail({
          to: user.email,
          recipientName: user.name || undefined,
          subject: "QLLH · Xác minh email / 验证邮箱",
          text: [
            "Vui lòng xác minh địa chỉ email để hoàn tất thiết lập tài khoản. / 请验证您的邮箱地址以完成账号设置。",
            `Xác minh email / 验证邮箱: ${url}`,
          ].join("\n\n"),
          securityNote: true,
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
        // Đăng nhập Google không qua bước TOTP, nên Admin chỉ được vào bằng
        // mật khẩu + TOTP (cổng đăng nhập chung hiện nút Google cho mọi người).
        if (source.method === "oauth" && existing.role === "ADMIN")
          return {
            error: "ADMIN_GOOGLE_DISABLED",
            errorDescription:
              "Administrators must sign in with password and TOTP",
          };
      },
      changeEmail: {
        enabled: true,
        updateEmailWithoutVerification: false,
        sendChangeEmailConfirmation: async ({ user, newEmail, url }) => {
          await Promise.all([
            enqueueMail({
              to: user.email,
              recipientName: user.name || undefined,
              subject: "QLLH · Yêu cầu đổi email / 更改邮箱",
              text: [
                "Có yêu cầu đổi email đăng nhập của tài khoản bạn. / 您的账号有一项更改登录邮箱的请求。",
                `Email mới / 新邮箱: ${newEmail}`,
                "Email mới chỉ có hiệu lực sau khi được xác minh. / 新邮箱验证后才会生效。",
              ].join("\n\n"),
              securityNote: true,
            }),
            enqueueMail({
              to: newEmail,
              recipientName: user.name || undefined,
              subject: "QLLH · Xác minh email mới / 验证新邮箱",
              text: [
                "Xác nhận đây là email đăng nhập mới của bạn. / 请确认这是您的新登录邮箱。",
                `Xác minh email mới / 验证新邮箱: ${url}`,
              ].join("\n\n"),
              securityNote: true,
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
        mustChangePassword: {
          type: "boolean",
          defaultValue: false,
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
        // ADR 0010: cảnh báo ít quan trọng chỉ gửi khi EMAIL_POLICY=all.
        if (!interesting.has(path) || !shouldSendSecurityAlert(path)) return;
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
          recipientName: current.user.name || undefined,
          subject: `QLLH · ${labels[path] ?? "Cảnh báo bảo mật / 安全提醒"}`,
          text: [
            "Tài khoản của bạn vừa có thay đổi bảo mật. / 您的账号刚刚发生了安全变更。",
            `Sự kiện / 事件: ${labels[path] ?? "Cảnh báo bảo mật / 安全提醒"}`,
            `Thiết bị / 设备: ${deviceText(current.session.userAgent ?? null)}`,
            `Thời điểm / 时间: ${new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", dateStyle: "short", timeStyle: "short" }).format(new Date())} (GMT+7)`,
            "Nếu không phải bạn, hãy đổi mật khẩu và liên hệ quản trị viên ngay. / 如非本人操作，请立即修改密码并联系管理员。",
          ].join("\n\n"),
          securityNote: true,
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
