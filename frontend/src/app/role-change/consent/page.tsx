import { getTranslations } from "next-intl/server";
import { AuthShell } from "@/components/auth-shell";
import { RoleChangeConsentForm } from "@/components/auth-recovery-forms";
import { titleFrom } from "@/lib/page-metadata";

export const generateMetadata = titleFrom("roleChangeConsentTitle");

export default async function RoleChangeConsentPage({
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
        <h1>{t("roleChangeConsentTitle")}</h1>
        <p>{t("roleChangeConsentSubtitle")}</p>
      </div>
      <RoleChangeConsentForm token={token} />
    </AuthShell>
  );
}
