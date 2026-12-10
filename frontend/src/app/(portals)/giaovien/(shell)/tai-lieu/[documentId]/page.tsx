import { PortalGuard } from "@/features/portals/layout/portal-frame";
import { DocumentScreen } from "@/features/m04/library/document-screen";
import { titleFrom } from "@/lib/page-metadata";

export const generateMetadata = titleFrom("m04LibraryDocument");

export default async function DocumentPage({
  params,
}: {
  params: Promise<{ documentId: string }>;
}) {
  const { documentId } = await params;
  return (
    <PortalGuard portal="teacher">
      <DocumentScreen documentId={documentId} />
    </PortalGuard>
  );
}
