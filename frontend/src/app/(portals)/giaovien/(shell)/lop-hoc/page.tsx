import { PortalGuard } from "@/features/portals/layout/portal-frame";
import { ClassesScreen } from "@/features/m02/classrooms/classes-screen";
import { titleFrom } from "@/lib/page-metadata";

export const generateMetadata = titleFrom("navClasses");

export default async function ClassesPage({
  searchParams,
}: {
  searchParams: Promise<{ courseId?: string | string[] }>;
}) {
  const { courseId } = await searchParams;
  return (
    <PortalGuard portal="teacher">
      <ClassesScreen
        initialCourseId={typeof courseId === "string" ? courseId : ""}
      />
    </PortalGuard>
  );
}
