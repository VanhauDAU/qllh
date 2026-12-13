import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getM01Actor } from "@qllh/backend/m01";
import type { MessageKey } from "@qllh/i18n";
import { portalForRole } from "@/features/portals/paths";
import { portalHref } from "@/features/portals/server-paths";
import { LeaveStaleShell } from "@/features/portals/layout/shell-context";
import { AuthShell } from "@/components/auth-shell";
import { LoginForm } from "@/features/portals/shared/login-form";
import { titleFrom } from "@/lib/page-metadata";

export const generateMetadata = titleFrom("login");

/**
 * Cổng đăng nhập duy nhất: mỗi tài khoản chỉ có một vai trò nên sau khi đăng
 * nhập (mật khẩu hoặc Google) hệ thống tự đưa vào cổng của vai trò đó.
 * `?error=` do Better Auth gắn khi đăng nhập Google thất bại.
 */
export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string | string[] }>;
}) {
  const actor = await getM01Actor(await headers(), {
    allowPasswordChangeRequired: true,
  }).catch(() => null);
  if (actor?.mustChangePassword) redirect(portalHref("student", "/bat-dau"));
  if (actor) redirect(portalHref(portalForRole(actor.role)));

  const [t, { error }] = await Promise.all([getTranslations(), searchParams]);
  const code = Array.isArray(error) ? error.at(-1) : error;
  const key = `err_${code}` as MessageKey;
  const googleError = code
    ? t.has(key)
      ? t(key)
      : t("err_GOOGLE_SIGN_IN_FAILED")
    : undefined;

  return (
    <AuthShell fit notice={t("loginStudentNote")}>
      <LeaveStaleShell />
      <LoginForm
        activationHref={portalHref("teacher", "/activate")}
        initialError={googleError}
        labels={{
          heading: t("loginTitle"),
          email: t("email"),
          emailPlaceholder: t("emailPlaceholder"),
          password: t("password"),
          passwordPlaceholder: t("passwordPlaceholder"),
          login: t("login"),
          remember: t("rememberMe"),
          orContinueWith: t("orContinueWith"),
          google: t("signInGoogle"),
          error: t("error"),
          devices: t("devices"),
          revoke: t("revoke"),
          forgotPassword: t("forgotPassword"),
          footerPrompt: t("haveInviteCode"),
          footerLinkText: t("activateLink"),
        }}
      />
    </AuthShell>
  );
}
