import { getTranslations } from "next-intl/server";
import { AuthShell } from "@/components/auth-shell";
import { ForgotPasswordForm } from "@/components/auth-recovery-forms";
import { titleFrom } from "@/lib/page-metadata";

export const generateMetadata = titleFrom("forgotPasswordTitle");

export default async function ForgotPasswordPage() {
  const t = await getTranslations();
  return (
    <AuthShell>
      <div className="auth-card-header">
        <h1>{t("forgotPasswordTitle")}</h1>
        <p>{t("forgotPasswordSubtitle")}</p>
      </div>
      <ForgotPasswordForm backHref="/login" />
    </AuthShell>
  );
}
