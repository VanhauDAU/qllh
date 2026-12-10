import { flattenSearchParams } from "@/features/portals/admin/types";
import { PortalGuard } from "@/features/portals/layout/portal-frame";
import { LibraryScreen } from "@/features/m04/library/library-screen";
import { titleFrom } from "@/lib/page-metadata";

export const generateMetadata = titleFrom("m04LibraryTitle");

export default async function LibraryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await flattenSearchParams(searchParams);
  return (
    <PortalGuard portal="teacher">
      <LibraryScreen query={query} />
    </PortalGuard>
  );
}
