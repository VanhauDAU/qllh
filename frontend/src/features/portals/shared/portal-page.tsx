import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getPortalAccess } from "@qllh/backend/portals/access";
import { PortalLoginPage } from "@/features/portals/shared/portal-login-page";
import { PortalFrame } from "../layout/portal-frame";
import { PortalHome } from "./portal-home";
import {
  portalPathForRole,
  portalRoles,
  type PortalKey,
} from "@/features/portals/paths";

export async function PortalPage({ portal }: { portal: PortalKey }) {
  const access = await getPortalAccess(await headers(), portalRoles[portal]);
  if (access.kind === "guest") return <PortalLoginPage portal={portal} />;
  if (access.kind === "other-portal") redirect(portalPathForRole(access.role));
  if (access.kind === "two-factor-setup") redirect("/admin/two-factor/setup");

  return (
    <PortalFrame portal={portal}>
      <PortalHome portal={portal} />
    </PortalFrame>
  );
}
