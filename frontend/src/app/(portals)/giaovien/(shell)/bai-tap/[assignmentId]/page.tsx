import { getAssignment } from "@qllh/services";
import { AssignmentDetailPage } from "@/features/m05/assignments/pages";
import { PortalGuard } from "@/features/portals/layout/portal-frame";
import { teacherEntityTitle } from "@/lib/teacher-page-title";

type Props = { params: Promise<{ assignmentId: string }> };

export async function generateMetadata({ params }: Props) {
  const { assignmentId } = await params;
  return teacherEntityTitle("navAssignments", async (actor) => {
    const detail = await getAssignment(actor, assignmentId);
    return detail.title || detail.code;
  });
}

export default async function Page({ params }: Props) {
  const { assignmentId } = await params;
  return (
    <PortalGuard portal="teacher">
      <AssignmentDetailPage assignmentId={assignmentId} />
    </PortalGuard>
  );
}
