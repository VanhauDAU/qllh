import { PortalSection } from "@/features/portals/shared/portal-section";
export default async function TeacherSectionPage({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  return <PortalSection portal="teacher" section={(await params).section} />;
}
