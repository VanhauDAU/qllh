import { MemberAssignmentsList } from "@/features/m05/submissions/member-assignments-section";
import { PortalGuard } from "@/features/portals/layout/portal-frame";
import { getViewer } from "@/features/portals/shared/viewer";
import { titleFrom } from "@/lib/page-metadata";

export const generateMetadata = titleFrom("navAssignments");

export default async function StudentAssignmentsPage() {
  const { timeZone } = await getViewer();
  return (
    <PortalGuard portal="student">
      <MemberAssignmentsList timeZone={timeZone} />
    </PortalGuard>
  );
}
