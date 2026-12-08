import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getPortalAccess } from "@qllh/backend/portals/access";
import { AuthShell } from "@/components/auth-shell";
import { PortalLoginPage } from "@/features/portals/shared/portal-login-page";
import { SignOutButton } from "@/features/portals/shared/sign-out-button";
import {
  portalPathForRole,
  portalPaths,
  portalRoles,
  type PortalKey,
} from "@/features/portals/paths";

export async function PortalPage({ portal }: { portal: PortalKey }) {
  const access = await getPortalAccess(await headers(), portalRoles[portal]);
  if (access.kind === "guest") return <PortalLoginPage portal={portal} />;
  if (access.kind === "other-portal") redirect(portalPathForRole(access.role));
  if (access.kind === "two-factor-setup") redirect("/admin/two-factor/setup");

  const t = await getTranslations();
  const roleLabel = {
    student: t("portalStudent"),
    teacher: t("portalTeacher"),
    admin: t("portalAdmin"),
  }[portal];

  return (
    <AuthShell>
      <div className="auth-card-header">
        <span className="badge">{roleLabel}</span>
        <h1>{t("accountSignedInTitle")}</h1>
        <p>{t("accountSignedInSubtitle")}</p>
      </div>
      <div className="form">
        <SignOutButton label={t("logout")} returnTo={portalPaths[portal]} />
      </div>
    </AuthShell>
  );
}
