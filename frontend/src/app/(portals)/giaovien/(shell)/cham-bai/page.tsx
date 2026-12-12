import { QueueScreen } from "@/features/m05/grading/queue";
import { PortalGuard } from "@/features/portals/layout/portal-frame";
import { titleFrom } from "@/lib/page-metadata";
export const generateMetadata = titleFrom("navGrading");
export default function Page() {
  return (
    <PortalGuard portal="teacher">
      <QueueScreen />
    </PortalGuard>
  );
}
