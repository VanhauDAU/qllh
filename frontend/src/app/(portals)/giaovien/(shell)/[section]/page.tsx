import { flattenSearchParams } from "@/features/portals/admin/types";
import {
  PortalSection,
  portalSectionTitleKey,
} from "@/features/portals/shared/portal-section";
import { sectionTitleMetadata } from "@/lib/page-metadata";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  const { section } = await params;
  return sectionTitleMetadata(portalSectionTitleKey("teacher", section));
}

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
