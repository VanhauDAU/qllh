import { flattenSearchParams } from "@/features/portals/admin/types";
import { PortalFrame } from "@/features/portals/layout/portal-frame";
import { StudentsScreen } from "@/features/m03/students/students-screen";
import { titleFrom } from "@/lib/page-metadata";

export const generateMetadata = titleFrom("m03StudentsTitle");

export default async function StudentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await flattenSearchParams(searchParams);
  return (
    <PortalFrame portal="teacher">
      <StudentsScreen query={query} />
    </PortalFrame>
  );
}
