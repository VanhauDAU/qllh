import { PortalSection } from "@/features/portals/shared/portal-section";
export default async function StudentSectionPage({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  return <PortalSection portal="student" section={(await params).section} />;
}
