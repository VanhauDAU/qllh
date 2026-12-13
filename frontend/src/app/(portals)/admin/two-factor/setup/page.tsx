import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getM01Actor } from "@qllh/backend/m01";
import { AuthShell } from "@/components/auth-shell";
import { TotpPanel } from "@/components/totp-panel";
import { portalForRole } from "@/features/portals/paths";
import { portalHref } from "@/features/portals/server-paths";
import { titleFrom } from "@/lib/page-metadata";

export const generateMetadata = titleFrom("totpSetupTitle");

export default async function TwoFactorSetupPage() {
  let actor;
  try {
    actor = await getM01Actor(await headers(), { admin: true });
  } catch {
    redirect(portalHref("admin"));
  }
  if (actor.role !== "ADMIN") redirect(portalHref(portalForRole(actor.role)));

  const t = await getTranslations();

  return (
    <AuthShell>
      <div className="auth-card-header">
        <span className="badge">{t("portalAdmin")}</span>
        <h1>{t("totpSetupTitle")}</h1>
        <p>{t("totpRequired")}</p>
      </div>
      <TotpPanel
        mode="setup"
        labels={{
          password: t("password"),
          setup: t("totpSetup"),
          code: t("totpCode"),
          verify: t("verify"),
          setupKey: t("totpSetupKey"),
          recovery: t("recoveryCodes"),
          error: t("error"),
        }}
      />
    </AuthShell>
  );
}
