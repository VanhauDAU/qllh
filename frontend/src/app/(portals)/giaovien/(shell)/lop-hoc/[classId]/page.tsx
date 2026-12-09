import { PortalGuard } from "@/features/portals/layout/portal-frame";
import { ClassDetailScreen } from "@/features/m02/classrooms/class-detail-screen";
import { getClassDetail } from "@qllh/services";
import { teacherEntityTitle } from "@/lib/teacher-page-title";

/** Tên lớp chỉ đọc được khi giáo viên có quyền với lớp; nếu không thì "Lớp học". */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ classId: string }>;
}) {
  const { classId } = await params;
  return teacherEntityTitle(
    "navClasses",
    async (actor) => (await getClassDetail(actor, classId)).name,
  );
}

export default async function ClassDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ classId: string }>;
  searchParams: Promise<{ tab?: string; muc?: string }>;
}) {
  const [{ classId }, { tab, muc }] = await Promise.all([params, searchParams]);
  return (
    <PortalGuard portal="teacher">
      <ClassDetailScreen classId={classId} tab={tab} section={muc} />
    </PortalGuard>
  );
}
