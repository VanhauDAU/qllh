import { AssignmentsPage } from "@/features/m05/assignments/pages";
import { PortalGuard } from "@/features/portals/layout/portal-frame";
import { titleFrom } from "@/lib/page-metadata";

export const generateMetadata = titleFrom("navAssignments");

export default function Page() {
  return (
    <PortalGuard portal="teacher">
      <AssignmentsPage />
    </PortalGuard>
  );
}
