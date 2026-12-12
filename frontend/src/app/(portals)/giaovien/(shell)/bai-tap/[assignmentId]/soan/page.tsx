import { AssignmentEditorScreen } from "@/features/m05/assignments/editor/editor-screen";
import { PortalGuard } from "@/features/portals/layout/portal-frame";
import { titleFrom } from "@/lib/page-metadata";

export const generateMetadata = titleFrom("m05AssignmentsEditorTitle");

export default async function Page({
  params,
}: {
  params: Promise<{ assignmentId: string }>;
}) {
  const { assignmentId } = await params;
  return (
    <PortalGuard portal="teacher">
      <AssignmentEditorScreen assignmentId={assignmentId} />
    </PortalGuard>
  );
}
