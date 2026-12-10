import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { getM01Actor } from "@qllh/backend/m01";
import { getFirstLoginState } from "@qllh/services";
import { AuthShell } from "@/components/auth-shell";
import { FirstLoginForm } from "@/features/m02/accounts/first-login-form";
import { portalPathForRole } from "@/features/portals/paths";
import { titleFrom } from "@/lib/page-metadata";

export const generateMetadata = titleFrom("m02AccountsFirstLoginPageTitle");

/**
 * Đăng nhập lần đầu của tài khoản Student do giáo viên cấp (ADR 0009). Nằm
 * ngoài khung cổng vì khung chuyển mọi trang khác về đây khi còn mật khẩu tạm.
 */
export default async function FirstLoginPage() {
  const actor = await getM01Actor(await headers(), {
    allowPasswordChangeRequired: true,
  }).catch(() => null);
  if (!actor) redirect("/login");
  if (actor.role !== "STUDENT") redirect(portalPathForRole(actor.role));
  if (!actor.mustChangePassword) redirect("/hocvien/lop-hoc");

  const [t, locale, state] = await Promise.all([
    getTranslations(),
    getLocale(),
    getFirstLoginState(actor),
  ]);

  return (
    <AuthShell mascot="welcome">
      <div className="auth-card-header">
        <span className="badge">{t("portalStudent")}</span>
        <h1>{t("m02AccountsFirstLoginTitle")}</h1>
        <p>{t("m02AccountsFirstLoginDescription")}</p>
      </div>
      {/* Ngôn ngữ mặc định là ngôn ngữ học viên đang xem trang. */}
      <FirstLoginForm initial={{ ...state, locale }} />
    </AuthShell>
  );
}
