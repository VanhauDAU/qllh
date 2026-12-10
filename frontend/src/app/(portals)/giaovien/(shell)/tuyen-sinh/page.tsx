import { flattenSearchParams } from "@/features/portals/admin/types";
import { PortalGuard } from "@/features/portals/layout/portal-frame";
import { AdmissionsDashboard } from "@/features/m02/admissions/teacher/admissions-dashboard";
import { titleFrom } from "@/lib/page-metadata";

export const generateMetadata = titleFrom("navAdmissions");

export default async function TeacherApplicationsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await flattenSearchParams(searchParams);
  return (
    <PortalGuard portal="teacher">
      <AdmissionsDashboard query={query} />
    </PortalGuard>
  );
}
