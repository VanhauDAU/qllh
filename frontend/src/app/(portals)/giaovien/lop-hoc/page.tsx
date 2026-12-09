import { PortalFrame } from "@/features/portals/layout/portal-frame";
import { ClassesScreen } from "@/features/m02/classrooms/classes-screen";

export default async function ClassesPage({
  searchParams,
}: {
  searchParams: Promise<{ courseId?: string | string[] }>;
}) {
  const { courseId } = await searchParams;
  return (
    <PortalFrame portal="teacher">
      <ClassesScreen
        initialCourseId={typeof courseId === "string" ? courseId : ""}
      />
    </PortalFrame>
  );
}
