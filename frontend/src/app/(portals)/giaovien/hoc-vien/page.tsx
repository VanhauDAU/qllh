import { PortalFrame } from "@/features/portals/layout/portal-frame";
import { StudentsScreen } from "@/features/m03/students/students-screen";
import { titleFrom } from "@/lib/page-metadata";
export const generateMetadata = titleFrom("m03StudentsTitle");
export default function StudentsPage() {
  return (
    <PortalFrame portal="teacher">
      <StudentsScreen />
    </PortalFrame>
  );
}
