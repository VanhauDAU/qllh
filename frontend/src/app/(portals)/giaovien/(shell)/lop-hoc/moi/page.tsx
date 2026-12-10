import { PortalGuard } from "@/features/portals/layout/portal-frame";
import { ClassCreatePage } from "@/features/m02/classrooms/class-create/class-create-page";
import { titleFrom } from "@/lib/page-metadata";

export const generateMetadata = titleFrom("m02ClassroomsClassCreate");

export default async function NewClassPage({
  searchParams,
}: {
  searchParams: Promise<{ courseId?: string | string[] }>;
}) {
  const { courseId } = await searchParams;
  return (
    <PortalGuard portal="teacher">
      <ClassCreatePage
        initialCourseId={typeof courseId === "string" ? courseId : ""}
      />
    </PortalGuard>
  );
}
