import { PortalPage } from "@/features/portals/shared/portal-page";
import { titleFrom } from "@/lib/page-metadata";

export const generateMetadata = titleFrom("portalTeacherLong");

export default function TeacherPortalPage() {
  return <PortalPage portal="teacher" />;
}
