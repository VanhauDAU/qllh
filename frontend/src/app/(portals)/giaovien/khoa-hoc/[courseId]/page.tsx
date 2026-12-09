import { PortalFrame } from "@/features/portals/layout/portal-frame";
import { CourseDetailScreen } from "@/features/m02/classrooms/course-detail-screen";

export default async function CourseDetailPage({
  params,
}: {
  params: Promise<{ courseId: string }>;
}) {
  const { courseId } = await params;
  return (
    <PortalFrame portal="teacher">
      <CourseDetailScreen courseId={courseId} />
    </PortalFrame>
  );
}
