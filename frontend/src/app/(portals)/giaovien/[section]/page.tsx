import { flattenSearchParams } from "@/features/portals/admin/types";
import { PortalSection } from "@/features/portals/shared/portal-section";

export default async function TeacherSectionPage({
  params,
  searchParams,
}: {
  params: Promise<{ section: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ section }, query] = await Promise.all([
    params,
    flattenSearchParams(searchParams),
  ]);
  return <PortalSection portal="teacher" section={section} query={query} />;
}
