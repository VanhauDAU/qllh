import { notFound } from "next/navigation";
import { DomainError } from "@qllh/domain";
import { getDocument, listFolderTree } from "@qllh/services";
import { getViewer } from "@/features/portals/shared/viewer";
import { DocumentDetail } from "./document-detail";
import { serializable } from "./types";

/** Trang chi tiết tài liệu: tải dữ liệu ở máy chủ, `router.refresh` làm mới. */
export async function DocumentScreen({ documentId }: { documentId: string }) {
  const { actor, timeZone } = await getViewer();
  const [detail, tree] = await Promise.all([
    getDocument(actor, documentId).catch((error: unknown) => {
      if (error instanceof DomainError && error.status === 404) return null;
      throw error;
    }),
    listFolderTree(actor),
  ]);
  if (!detail) notFound();
  return (
    <DocumentDetail
      detail={serializable(detail)}
      folders={serializable(tree.folders)}
      timeZone={timeZone}
      readOnly={false}
    />
  );
}
