import { flattenSearchParams } from "@/features/portals/admin/types";
import { PortalFrame } from "@/features/portals/layout/portal-frame";
import { InvitationsScreen } from "@/features/m02/admissions/teacher/invitations-screen";
import { titleFrom } from "@/lib/page-metadata";

export const generateMetadata = titleFrom("navClassInvites");

export default async function TeacherInvitationsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await flattenSearchParams(searchParams);
  return (
    <PortalFrame portal="teacher">
      <InvitationsScreen query={query} />
    </PortalFrame>
  );
}
