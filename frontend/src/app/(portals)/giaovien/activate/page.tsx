import Link from "next/link";
import { loginHref } from "@/features/portals/server-paths";
import { getTranslations } from "next-intl/server";
import { AuthShell } from "@/components/auth-shell";
import { ActivationForm } from "@/components/activation-form";
import { titleFrom } from "@/lib/page-metadata";

export const generateMetadata = titleFrom("activateTitle");

export default async function ActivatePage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const [t, { token = "" }] = await Promise.all([
    getTranslations(),
    searchParams,
  ]);

  return (
    <AuthShell>
      <div className="auth-card-header">
        <span className="badge">{t("portalTeacher")}</span>
        <h1>{t("activateTitle")}</h1>
        <p>{t("activateSubtitle")}</p>
      </div>
      <ActivationForm
        token={token}
        loginHref="/login"
        labels={{
          token: t("activationToken"),
          tokenPlaceholder: t("activationTokenPlaceholder"),
          tokenReady: t("activationTokenReady"),
          phone: t("phone"),
          phonePlaceholder: t("phonePlaceholder"),
          password: t("password"),
          passwordHint: t("passwordHint"),
          language: t("language"),
          timezone: t("timezone"),
          activate: t("activate"),
          done: t("activationDone"),
          error: t("error"),
        }}
      />
      <div className="auth-links">
        <div className="auth-link-row">
          <span>{t("haveAccount")}</span>
          <Link className="text-link" href={loginHref()}>
            {t("backToLogin")}
          </Link>
        </div>
      </div>
    </AuthShell>
  );
}
