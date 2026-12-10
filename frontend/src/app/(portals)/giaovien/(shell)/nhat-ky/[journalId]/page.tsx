import { PortalGuard } from "@/features/portals/layout/portal-frame";
import { JournalEditorScreen } from "@/features/m04/journal/journal-editor-screen";
import { getJournal } from "@qllh/services";
import { teacherEntityTitle } from "@/lib/teacher-page-title";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ journalId: string }>;
}) {
  const { journalId } = await params;
  return teacherEntityTitle("navJournal", async (actor) => {
    const row = await getJournal(actor, journalId);
    return row.draftRevision?.title || row.publishedRevision?.title || row.code;
  });
}

export default async function JournalPage({
  params,
}: {
  params: Promise<{ journalId: string }>;
}) {
  return (
    <PortalGuard portal="teacher">
      <JournalEditorScreen journalId={(await params).journalId} />
    </PortalGuard>
  );
}
