import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { db } from "@qllh/database";
import { enqueueMail } from "@qllh/services";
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
      requireEmailVerification: true,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, url }) => {
        await enqueueMail({
          to: user.email,
          subject: "QLLH · Đặt lại mật khẩu / 重置密码",
          text: `Đặt lại mật khẩu / 重置密码: ${url}`,
        });
      },
    },
    emailVerification: {
      sendVerificationEmail: async ({ user, url }) => {
        await enqueueMail({
          to: user.email,
          subject: "QLLH · Xác minh email / 验证邮箱",
          text: `Xác minh email / 验证邮箱: ${url}`,
        });
      },
    },
    user: {
      additionalFields: {
        role: {
          type: ["ADMIN", "TEACHER", "STUDENT"],
          defaultValue: "STUDENT",
          input: false,
        },
      },
    },
    session: { cookieCache: { enabled: false } },
    rateLimit: { enabled: true, storage: "database", modelName: "rateLimit" },
  });
}
let instance: ReturnType<typeof configureAuth> | undefined;
export function getAuth() {
  return (instance ??= configureAuth());
}
