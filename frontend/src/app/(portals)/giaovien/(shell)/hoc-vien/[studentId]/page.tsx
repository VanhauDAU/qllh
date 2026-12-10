import { PortalGuard } from "@/features/portals/layout/portal-frame";
import { StudentDetailScreen } from "@/features/m03/students/student-detail-screen";
import { teacherEntityTitle } from "@/lib/teacher-page-title";
import { getStudent } from "@qllh/services";
export async function generateMetadata({
  params,
}: {
  params: Promise<{ studentId: string }>;
}) {
  const { studentId } = await params;
  return teacherEntityTitle(
    "m03StudentsTitle",
    async (actor) => (await getStudent(actor, studentId)).name,
  );
}
/** Tab (`?tab=`) do màn hình client tự đọc: đổi tab không gọi máy chủ. */
export default async function StudentPage({
  params,
}: {
  params: Promise<{ studentId: string }>;
}) {
  const { studentId } = await params;
  return (
    <PortalGuard portal="teacher">
      <StudentDetailScreen studentId={studentId} />
    </PortalGuard>
  );
}
