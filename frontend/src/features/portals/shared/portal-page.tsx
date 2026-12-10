import { PortalLoginPage } from "@/features/portals/shared/portal-login-page";
import { PortalGuard } from "../layout/portal-frame";
import { getViewerPortalAccess } from "./viewer";
import { PortalHome } from "./portal-home";
import { portalRoles, type PortalKey } from "@/features/portals/paths";

/** Trang chủ cổng: khách thấy form đăng nhập, người dùng đúng vai trò thấy tổng quan. */
export async function PortalPage({ portal }: { portal: PortalKey }) {
  const access = await getViewerPortalAccess(portalRoles[portal]);
  if (access.kind === "guest") return <PortalLoginPage portal={portal} />;
  return (
    <PortalGuard portal={portal}>
      <PortalHome portal={portal} />
    </PortalGuard>
  );
}
