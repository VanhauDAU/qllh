import { PortalSection } from "@/features/portals/shared/portal-section";
export default async function AdminSectionPage({
  params,
  searchParams,
}: {
  params: Promise<{ section: string }>;
  searchParams: Promise<{ q?: string; status?: string }>;
}) {
  return (
    <PortalSection
      portal="admin"
      section={(await params).section}
      query={await searchParams}
    />
  );
}
