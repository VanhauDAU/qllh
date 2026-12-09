import { PortalFrame } from "@/features/portals/layout/portal-frame";
import { ClassDetailScreen } from "@/features/m02/classrooms/class-detail-screen";

export default async function ClassDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ classId: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const [{ classId }, { tab }] = await Promise.all([params, searchParams]);
  return (
    <PortalFrame portal="teacher">
      <ClassDetailScreen classId={classId} tab={tab} />
    </PortalFrame>
  );
}
