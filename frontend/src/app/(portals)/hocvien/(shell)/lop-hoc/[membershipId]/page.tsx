import { PortalGuard } from "@/features/portals/layout/portal-frame";
import { StudentClassScreen } from "@/features/m03/student/student-class-screen";
import { titleFrom } from "@/lib/page-metadata";

export const generateMetadata = titleFrom("m03StudentClassTitle");

/** Tab (`?tab=`) do màn hình client tự đọc: đổi tab không gọi máy chủ. */
export default async function StudentClassPage({
  params,
}: {
  params: Promise<{ membershipId: string }>;
}) {
  const { membershipId } = await params;
  return (
    <PortalGuard portal="student">
      <StudentClassScreen membershipId={membershipId} />
    </PortalGuard>
  );
}
