import { ResultsPage } from "@/features/m05/grading/member-results-section";
import { PortalGuard } from "@/features/portals/layout/portal-frame";
import { titleFrom } from "@/lib/page-metadata";
export const generateMetadata = titleFrom("navResults");
export default function Page() {
  return (
    <PortalGuard portal="student">
      <ResultsPage />
    </PortalGuard>
  );
}
