import { MemberAssignmentScreen } from "@/features/m05/submissions/member-assignment-screen";
import { PortalGuard } from "@/features/portals/layout/portal-frame";
import { getViewer } from "@/features/portals/shared/viewer";
import { titleFrom } from "@/lib/page-metadata";

export const generateMetadata = titleFrom("m05SubmissionsTitle");

export default async function StudentAssignmentPage({
  params,
}: {
  params: Promise<{ assignmentId: string }>;
}) {
  const [{ assignmentId }, { timeZone }] = await Promise.all([
    params,
    getViewer(),
  ]);
  return (
    <PortalGuard portal="student">
      <MemberAssignmentScreen
        key={assignmentId}
        assignmentId={assignmentId}
        timeZone={timeZone}
      />
    </PortalGuard>
  );
}
