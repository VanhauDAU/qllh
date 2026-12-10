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

/** Tab (`?tab=`, `?muc=`) do màn hình client tự đọc: đổi tab không gọi máy chủ. */
export default async function ClassDetailPage({
  params,
}: {
  params: Promise<{ classId: string }>;
}) {
  const { classId } = await params;
  return (
    <PortalGuard portal="teacher">
      <ClassDetailScreen classId={classId} />
    </PortalGuard>
  );
}
