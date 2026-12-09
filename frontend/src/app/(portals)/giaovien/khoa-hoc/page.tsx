import { PortalFrame } from "@/features/portals/layout/portal-frame";
import { CoursesScreen } from "@/features/m02/classrooms/courses-screen";

export default function CoursesPage() {
  return (
    <PortalFrame portal="teacher">
      <CoursesScreen />
    </PortalFrame>
  );
}
