import { getTranslations } from "next-intl/server";
import { AuthShell } from "@/components/auth-shell";
import { ForgotPasswordForm } from "@/components/auth-recovery-forms";
import { portalPaths, type PortalKey } from "@/features/portals/paths";
import { titleFrom } from "@/lib/page-metadata";

export const generateMetadata = titleFrom("forgotPasswordTitle");

export default async function ForgotPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ portal?: string }>;
}) {
  const [t, { portal }] = await Promise.all([getTranslations(), searchParams]);
  const backHref =
    portal === "teacher" || portal === "student"
      ? portalPaths[portal as PortalKey]
      : "/";
  return (
    <AuthShell>
      <div className="auth-card-header">
        <h1>{t("forgotPasswordTitle")}</h1>
        <p>{t("forgotPasswordSubtitle")}</p>
      </div>
      <ForgotPasswordForm backHref={backHref} />
    </AuthShell>
  );
}
