/**
 * Sao chép tài liệu (`DOCUMENT-019`): tài liệu mới mã mới, V1 là bản sao của
 * một phiên bản. Tệp: dự trữ quota trước (hết thì `QUOTA_EXCEEDED`), sao chép
 * object sang key tải lên của đối tượng mới rồi để worker xác minh như một lượt
 * tải bình thường (onReady đặt phiên bản hiện tại). Không sao chép chia sẻ.
 */
import { M04_EVENTS, M04_LIMITS } from "@qllh/domain";
import { z } from "zod";
import {
  createId,
  withIdempotency,
  writeOutbox,
  type IdempotencyOptions,
} from "../../m01/shared";
import type { M02Actor } from "../../m02/shared";
import {
  dbNow,
  ensureLibraryRoot,
  m04Error,
  nextDocumentCode,
  readM04Settings,
  teacherTransaction,
} from "../shared";
import { reserveBytes } from "../storage/quota";
import { copyObject, uploadKey } from "../storage/s3";
import { cancelUpload } from "../storage/uploads";
import {
  assertDocumentNameFree,
  documentSearchText,
  libraryEvent,
  loadDocument,
  loadFolder,
  lockLibrary,
  normalizeName,
  suggestName,
  libraryIdSchema,
} from "./common";
import { assertDocumentCapacity } from "./file-hooks";

const copySchema = z.object({
  versionId: libraryIdSchema.optional(),
  folderId: libraryIdSchema.optional(),
  name: z.string().trim().min(1).max(M04_LIMITS.documentNameMax).optional(),
});

export async function copyDocument(
  actor: M02Actor,
  documentId: string,
  rawInput: unknown,
  options?: IdempotencyOptions,
) {
  const input = copySchema.parse(rawInput);
  return withIdempotency(
    {
      actorId: actor.id,
      operation: "m04.document.copy",
      key: options?.idempotencyKey,
      payload: { documentId, input },
    },
    async (guard) => {
      const planned = await teacherTransaction(
        actor,
        { write: true },
        ({ tx, workspaceId }) =>
          guard(tx, async () => {
            const scope = { tx, workspaceId };
            await lockLibrary(tx, workspaceId);
            const source = await loadDocument(scope, documentId, {
              trashed: false,
            });
            const versionId = input.versionId ?? source.currentVersionId;
            const version = versionId
              ? await tx.documentVersion.findFirst({
                  where: {
                    workspaceId,
                    id: versionId,
                    documentId: source.id,
                    trashedAt: null,
                  },
                  include: { asset: true },
                })
              : null;
            if (!version) throw m04Error("VERSION_NOT_FOUND");
            if (!version.externalUrl && version.asset?.status !== "READY")
              throw m04Error("OBJECT_NOT_READY", { versionIds: [version.id] });
            const folderId =
              input.folderId ??
              source.folderId ??
              (await ensureLibraryRoot(tx, workspaceId, actor.id));
            await loadFolder(scope, folderId);
            await assertDocumentCapacity(tx, workspaceId);
            const name =
              input.name ?? (await suggestName(scope, folderId, source.name));
            await assertDocumentNameFree(scope, folderId, name);
            const code = await nextDocumentCode(tx, workspaceId);
            const document = await tx.document.create({
              data: {
                workspaceId,
                folderId,
                code,
                kind: source.kind,
                name,
                normalizedName: normalizeName(name),
                description: source.description,
                tags: source.tags,
                searchText: documentSearchText({ ...source, name, code }),
                createdById: actor.id,
              },
            });
            let copy: {
              assetId: string;
              from: string;
              to: string;
              mime: string;
            } | null = null;
            if (version.externalUrl) {
              const created = await tx.documentVersion.create({
                data: {
                  workspaceId,
                  documentId: document.id,
                  number: 1,
                  externalUrl: version.externalUrl,
                  externalProvider: version.externalProvider,
                  createdById: actor.id,
                },
              });
              await tx.document.update({
                where: { id: document.id },
                data: { currentVersionId: created.id },
              });
            } else {
              const asset = version.asset!;
              const bytes = asset.bytes ?? asset.expectedBytes ?? 0n;
              await reserveBytes(tx, workspaceId, bytes);
              const now = await dbNow(tx);
              const settings = await readM04Settings(tx, [
                "storage.reservation_ttl_hours",
              ]);
              const assetId = createId();
              await tx.mediaAsset.create({
                data: {
                  id: assetId,
                  workspaceId,
                  purpose: "DOCUMENT_FILE",
                  objectKey: uploadKey(workspaceId, assetId),
                  originalName: asset.originalName,
                  extension: asset.extension,
                  declaredMime: asset.detectedMime ?? asset.declaredMime,
                  expectedBytes: bytes,
                  formatGroup: asset.formatGroup,
                  createdById: actor.id,
                },
              });
              await tx.uploadReservation.create({
                data: {
                  workspaceId,
                  assetId,
                  bytes,
                  expiresAt: new Date(
                    now.getTime() +
                      settings["storage.reservation_ttl_hours"] * 3_600_000,
                  ),
                },
              });
              await tx.documentVersion.create({
                data: {
                  workspaceId,
                  documentId: document.id,
                  number: 1,
                  assetId,
                  createdById: actor.id,
                },
              });
              copy = {
                assetId,
                from: asset.derivedObjectKey ?? asset.objectKey,
                to: uploadKey(workspaceId, assetId),
                mime:
                  asset.detectedMime ??
                  asset.declaredMime ??
                  "application/octet-stream",
              };
            }
            await libraryEvent(tx, {
              actor,
              workspaceId,
              event: M04_EVENTS.documentCopied,
              targetType: "Document",
              targetId: document.id,
              payload: { sourceId: source.id, versionId: version.id },
            });
            return { id: document.id, code, copy };
          }),
      );
      if (planned.copy) {
        const { assetId, from, to, mime } = planned.copy;
        try {
          await copyObject(from, to, mime);
        } catch (error) {
          await cancelUpload(actor, assetId).catch(() => undefined);
          throw error;
        }
        await teacherTransaction(
          actor,
          { write: true },
          async ({ tx, workspaceId }) => {
            const moved = await tx.mediaAsset.updateMany({
              where: { id: assetId, workspaceId, status: "PENDING" },
              data: { status: "UPLOADED", nextAttemptAt: null },
            });
            if (moved.count)
              await writeOutbox(tx, {
                type: M04_EVENTS.objectUploaded,
                dedupeKey: `${M04_EVENTS.objectUploaded}:${assetId}`,
                payload: { assetId, workspaceId },
              });
          },
        );
      }
      return { id: planned.id, code: planned.code };
    },
  );
}
