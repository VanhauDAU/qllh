import { PortalGuard } from "@/features/portals/layout/portal-frame";
import { StudentDocumentsScreen } from "@/features/m04/library/member-documents";
import { titleFrom } from "@/lib/page-metadata";

export const generateMetadata = titleFrom("navMaterials");

export default function StudentDocumentsPage() {
  return (
    <PortalGuard portal="student">
      <StudentDocumentsScreen />
    </PortalGuard>
  );
}
