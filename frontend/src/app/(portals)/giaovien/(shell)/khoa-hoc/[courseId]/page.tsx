import { PortalGuard } from "@/features/portals/layout/portal-frame";
import { CourseDetailScreen } from "@/features/m02/classrooms/course-detail-screen";
import { getCourse } from "@qllh/services";
import { teacherEntityTitle } from "@/lib/teacher-page-title";

/** Tên khóa chỉ đọc được khi giáo viên có quyền; nếu không thì "Khóa học". */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ courseId: string }>;
}) {
  const { courseId } = await params;
  return teacherEntityTitle(
    "navCourses",
    async (actor) => (await getCourse(actor, courseId)).name,
  );
}

export default async function CourseDetailPage({
  params,
}: {
  params: Promise<{ courseId: string }>;
}) {
  const { courseId } = await params;
  return (
    <PortalGuard portal="teacher">
      <CourseDetailScreen courseId={courseId} />
    </PortalGuard>
  );
}
