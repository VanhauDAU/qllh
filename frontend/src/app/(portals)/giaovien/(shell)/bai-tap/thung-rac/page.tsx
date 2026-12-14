import { listAssignmentTrash } from "@qllh/services";
import { AssignmentTrashScreen } from "@/features/m05/assignments/trash-screen";
import { PortalGuard } from "@/features/portals/layout/portal-frame";
import { getViewer } from "@/features/portals/shared/viewer";
import { titleFrom } from "@/lib/page-metadata";

export const generateMetadata = titleFrom("m05AssignmentsTrashPage");

async function TrashPage({ page }: { page: number }) {
  const { actor } = await getViewer();
  return (
    <AssignmentTrashScreen
      trash={await listAssignmentTrash(actor, page)}
      page={page}
    />
  );
}

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const value = Number((await searchParams).page);
  const page =
    Number.isSafeInteger(value) && value > 0 && value < 1_000_000 ? value : 1;
  return (
    <PortalGuard portal="teacher">
      <TrashPage page={page} />
    </PortalGuard>
  );
}
