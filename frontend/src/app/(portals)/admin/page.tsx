import { PortalPage } from "@/features/portals/shared/portal-page";
import { titleFrom } from "@/lib/page-metadata";

export const generateMetadata = titleFrom("portalAdminLong");

export default function AdminPortalPage() {
  return <PortalPage portal="admin" />;
}
