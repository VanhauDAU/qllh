import { PortalPage } from "@/features/portals/shared/portal-page";
import { titleFrom } from "@/lib/page-metadata";

export const generateMetadata = titleFrom("portalStudentLong");

export default function StudentPortalPage() {
  return <PortalPage portal="student" />;
}
