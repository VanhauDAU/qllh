import { PortalFrame } from "@/features/portals/layout/portal-frame";
import { CoursesScreen } from "@/features/m02/classrooms/courses-screen";
import { titleFrom } from "@/lib/page-metadata";

export const generateMetadata = titleFrom("navCourses");

export default function CoursesPage() {
  return (
    <PortalFrame portal="teacher">
      <CoursesScreen />
    </PortalFrame>
  );
}
