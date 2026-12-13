import Link from "next/link";
import { loginHref } from "@/features/portals/server-paths";
import { getTranslations } from "next-intl/server";
import { AuthShell } from "@/components/auth-shell";
import { TotpPanel } from "@/components/totp-panel";
import { titleFrom } from "@/lib/page-metadata";

export const generateMetadata = titleFrom("totpChallengeTitle");

export default async function TwoFactorChallengePage() {
  const t = await getTranslations();

  return (
    <AuthShell>
      <div className="auth-card-header">
        <span className="badge">{t("portalAdmin")}</span>
        <h1>{t("totpChallengeTitle")}</h1>
        <p>{t("totpChallengeSubtitle")}</p>
      </div>
      <TotpPanel
        mode="challenge"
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
      <div className="auth-links">
        <div className="auth-link-row">
          <Link className="text-link" href={loginHref()}>
            {t("backToLogin")}
          </Link>
        </div>
      </div>
    </AuthShell>
  );
}
