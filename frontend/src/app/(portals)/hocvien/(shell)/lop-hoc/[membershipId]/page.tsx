import { PortalGuard } from "@/features/portals/layout/portal-frame";
import { StudentClassScreen } from "@/features/m03/student/student-class-screen";
import { titleFrom } from "@/lib/page-metadata";

export const generateMetadata = titleFrom("m03StudentClassTitle");

export default async function StudentClassPage({
  params,
  searchParams,
}: {
  params: Promise<{ membershipId: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const [{ membershipId }, { tab }] = await Promise.all([params, searchParams]);
  return (
    <PortalGuard portal="student">
      <StudentClassScreen membershipId={membershipId} tab={tab} />
    </PortalGuard>
  );
}
