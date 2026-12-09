import { flattenSearchParams } from "@/features/portals/admin/types";
import { PortalFrame } from "@/features/portals/layout/portal-frame";
import { AdmissionsDashboard } from "@/features/m02/admissions/teacher/admissions-dashboard";
import { titleFrom } from "@/lib/page-metadata";

export const generateMetadata = titleFrom("navApplications");

export default async function TeacherApplicationsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await flattenSearchParams(searchParams);
  return (
    <PortalFrame portal="teacher">
      <AdmissionsDashboard query={query} />
    </PortalFrame>
  );
}
