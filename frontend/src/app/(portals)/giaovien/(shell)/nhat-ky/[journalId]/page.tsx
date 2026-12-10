import { PortalGuard } from "@/features/portals/layout/portal-frame";
import { JournalEditorScreen } from "@/features/m04/journal/journal-editor-screen";
import { titleFrom } from "@/lib/page-metadata";

export const generateMetadata = titleFrom("navJournal");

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
