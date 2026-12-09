import { getTranslations } from "next-intl/server";
import { AuthShell } from "@/components/auth-shell";
import { ResetPasswordForm } from "@/components/auth-recovery-forms";
import { titleFrom } from "@/lib/page-metadata";

export const generateMetadata = titleFrom("resetPasswordTitle");

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; error?: string }>;
}) {
  const [t, { token, error }] = await Promise.all([
    getTranslations(),
    searchParams,
  ]);
  return (
    <AuthShell>
      <div className="auth-card-header">
        <h1>{t("resetPasswordTitle")}</h1>
        <p>{t("resetPasswordSubtitle")}</p>
      </div>
      <ResetPasswordForm token={error ? "" : (token ?? "")} />
    </AuthShell>
  );
}
