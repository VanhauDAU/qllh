import { PortalGuard } from "@/features/portals/layout/portal-frame";
import { JournalList } from "@/features/m04/journal/class-journal-tab";
import { titleFrom } from "@/lib/page-metadata";

export const generateMetadata = titleFrom("navJournal");

export default function JournalsPage() {
  return (
    <PortalGuard portal="teacher">
      <JournalList heading />
    </PortalGuard>
  );
}
