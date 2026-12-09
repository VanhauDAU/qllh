import { flattenSearchParams } from "@/features/portals/admin/types";
import { PortalFrame } from "@/features/portals/layout/portal-frame";
import { AdmissionsDashboard } from "@/features/m02/admissions/teacher/admissions-dashboard";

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
