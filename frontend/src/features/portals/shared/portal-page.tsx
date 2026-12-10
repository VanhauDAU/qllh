import { PortalGuard } from "../layout/portal-frame";
import { PortalHome } from "./portal-home";
import type { PortalKey } from "@/features/portals/paths";

/** Trang chủ cổng; khách được `PortalGuard` chuyển về `/login`. */
export async function PortalPage({ portal }: { portal: PortalKey }) {
  return (
    <PortalGuard portal={portal}>
      <PortalHome portal={portal} />
    </PortalGuard>
  );
}
