import { PortalFrame } from "@/features/portals/layout/portal-frame";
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
export default async function StudentPage({
  params,
  searchParams,
}: {
  params: Promise<{ studentId: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const [{ studentId }, { tab }] = await Promise.all([params, searchParams]);
  return (
    <PortalFrame portal="teacher">
      <StudentDetailScreen studentId={studentId} tab={tab} />
    </PortalFrame>
  );
}
