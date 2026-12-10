/**
 * Kho tài liệu cắm vào pipeline lưu trữ (hợp đồng mục 4): guard `DOCUMENT_FILE`
 * khi dự trữ, tạo tài liệu/phiên bản "Đang xử lý" ngay lúc giữ chỗ để danh sách
 * hiện tệp đang tải, chuyển phiên bản hiện tại khi `READY` (DOCUMENT-027), dọn
 * khi lượt tải bị hủy/hết hạn.
 */
import { M04_EVENTS } from "@qllh/domain";
import {
  nextDocumentCode,
  ensureLibraryRoot,
  m04Error,
  readM04Settings,
  registerPurposeGuard,
} from "../shared";
import { registerObjectHooks } from "../storage/hooks";
import {
  assertDocumentNameFree,
  documentNameFromFile,
  documentSearchText,
  libraryEvent,
  loadDocument,
  loadFolder,
  lockLibrary,
  normalizeName,
  type Tx,
} from "./common";

/** Số tài liệu chưa xóa vĩnh viễn (kể cả thùng rác) so với `library.max_documents`. */
export async function assertDocumentCapacity(
  tx: Tx,
  workspaceId: string,
  adding = 1,
) {
  const settings = await readM04Settings(tx, ["library.max_documents"]);
  const count = await tx.document.count({
    where: { workspaceId, purgedAt: null },
  });
  if (count + adding > settings["library.max_documents"])
    throw m04Error("LIBRARY_LIMIT_REACHED", {
      kind: "DOCUMENTS",
      limit: settings["library.max_documents"],
    });
}

registerPurposeGuard("DOCUMENT_FILE", async (tx, _actor, ctx) => {
  const scope = { tx, workspaceId: ctx.workspaceId };
  if (ctx.context.documentId) {
    const document = await loadDocument(scope, ctx.context.documentId, {
      trashed: false,
    });
    // Tài liệu liên kết chỉ có phiên bản liên kết (trigger `version.kind`).
    if (document.kind !== "FILE")
      throw m04Error("UPLOAD_MISMATCH", { reason: "LINK_DOCUMENT" });
    return;
  }
  if (ctx.context.folderId) await loadFolder(scope, ctx.context.folderId);
  await lockLibrary(tx, ctx.workspaceId);
  await assertDocumentCapacity(tx, ctx.workspaceId);
});

registerObjectHooks("DOCUMENT_FILE", {
  async onReserved(tx, ctx) {
    const scope = { tx, workspaceId: ctx.workspaceId };
    const actor = { id: ctx.uploaderId ?? "", requestId: ctx.requestId };
    if (ctx.context.documentId) {
      const document = await loadDocument(scope, ctx.context.documentId, {
        trashed: false,
      });
      const last = await tx.documentVersion.aggregate({
        where: { workspaceId: ctx.workspaceId, documentId: document.id },
        _max: { number: true },
      });
      const version = await tx.documentVersion.create({
        data: {
          workspaceId: ctx.workspaceId,
          documentId: document.id,
          number: (last._max.number ?? 0) + 1,
          assetId: ctx.assetId,
          createdById: actor.id,
        },
      });
      await libraryEvent(tx, {
        actor,
        workspaceId: ctx.workspaceId,
        event: M04_EVENTS.versionCreated,
        targetType: "DocumentVersion",
        targetId: version.id,
        payload: { documentId: document.id, number: version.number },
      });
      return;
    }
    const folderId =
      ctx.context.folderId ??
      (await ensureLibraryRoot(tx, ctx.workspaceId, actor.id));
    const name = documentNameFromFile(ctx.name);
    await assertDocumentNameFree(scope, folderId, name);
    const code = await nextDocumentCode(tx, ctx.workspaceId);
    const document = await tx.document.create({
      data: {
        workspaceId: ctx.workspaceId,
        folderId,
        code,
        kind: "FILE",
        name,
        normalizedName: normalizeName(name),
        searchText: documentSearchText({ name, code }),
        createdById: actor.id,
      },
    });
    await tx.documentVersion.create({
      data: {
        workspaceId: ctx.workspaceId,
        documentId: document.id,
        number: 1,
        assetId: ctx.assetId,
        createdById: actor.id,
      },
    });
    await libraryEvent(tx, {
      actor,
      workspaceId: ctx.workspaceId,
      event: M04_EVENTS.documentCreated,
      targetType: "Document",
      targetId: document.id,
      payload: { folderId },
    });
  },

  /** Phiên bản mới nhất đã xác minh thành phiên bản hiện tại (bản cũ hơn thì không). */
  async onReady(tx, ctx) {
    const version = await tx.documentVersion.findFirst({
      where: { workspaceId: ctx.workspaceId, assetId: ctx.assetId },
      select: {
        id: true,
        number: true,
        documentId: true,
        trashedAt: true,
        asset: { select: { bytes: true } },
        document: {
          select: { currentVersion: { select: { number: true } } },
        },
      },
    });
    if (!version || version.trashedAt) return;
    await tx.documentVersion.update({
      where: { id: version.id },
      data: { bytes: version.asset?.bytes ?? null },
    });
    const current = version.document.currentVersion;
    if (!current || current.number < version.number)
      await tx.document.update({
        where: { id: version.documentId },
        data: { currentVersionId: version.id },
      });
  },

  /** Lượt tải hủy/hết hạn: bỏ phiên bản; tài liệu không còn phiên bản nào thì bỏ luôn. */
  async onCancelled(tx, ctx) {
    const version = await tx.documentVersion.findFirst({
      where: { workspaceId: ctx.workspaceId, assetId: ctx.assetId },
      select: { id: true, documentId: true },
    });
    if (!version) return;
    await tx.documentVersion.delete({ where: { id: version.id } });
    const left = await tx.documentVersion.count({
      where: { workspaceId: ctx.workspaceId, documentId: version.documentId },
    });
    if (!left) await tx.document.delete({ where: { id: version.documentId } });
  },
});
