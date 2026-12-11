/**
 * Xác minh đối tượng không cần máy quét (thiết kế 8.3, Q-ClamAV tắt).
 * Worker gọi `processUploadedObject` cho `m04.object.uploaded` và cho lượt thử
 * lại `FAILED`. Claim nguyên tử `UPLOADED|FAILED → SCANNING`; chỉ `READY` khi
 * object đã nằm ở key `r/` (STORAGE-049).
 */
import { createHash } from "node:crypto";
import { M04_LIMITS, type FormatGroup, type MediaPurpose } from "@qllh/domain";
import { createId, writeAudit, writeOutbox } from "../../m01/shared";
import {
  dbNow,
  M04_EVENTS,
  m04SystemWorkspaceTransaction,
  readM04Settings,
} from "../shared";
import { objectHooks } from "./hooks";
import {
  inspectObject,
  VerifyRejection,
  type Inspected,
  type Thumbnail,
} from "./inspect";
import { chargeDerivedBytes, releaseReservation, settleBytes } from "./quota";
import { copyObject, deleteObject, putObject, verifiedKey } from "./s3";

const SCAN_SKIPPED = "SKIPPED_SCAN_DISABLED";
const THUMB_MIME = "image/webp";

export type ProcessResult =
  | { status: "SKIPPED" }
  | { status: "READY"; assetId: string }
  | { status: "REJECTED"; assetId: string; code: string }
  | { status: "FAILED"; assetId: string; attempt: number };

/** Lùi thử lại: 1, 2, 4, 8 phút… */
export function retryDelayMs(attempt: number) {
  return 60_000 * 2 ** Math.max(0, attempt - 1);
}

export async function processUploadedObject(input: {
  assetId: string;
  workspaceId: string;
  requestId: string;
}): Promise<ProcessResult> {
  const { assetId, workspaceId, requestId } = input;
  const claimed = await m04SystemWorkspaceTransaction(
    workspaceId,
    requestId,
    async (tx) => {
      const now = await dbNow(tx);
      const moved = await tx.mediaAsset.updateMany({
        where: {
          id: assetId,
          workspaceId,
          OR: [
            { status: "UPLOADED" },
            {
              status: "FAILED",
              // `nextAttemptAt` rỗng: lỗi chờ người xử lý (ví dụ thiếu object), không tự thử.
              nextAttemptAt: { lte: now },
            },
          ],
        },
        data: { status: "SCANNING" },
      });
      if (!moved.count) return null;
      const asset = await tx.mediaAsset.findUniqueOrThrow({
        where: { id: assetId },
      });
      const settings = await readM04Settings(tx, [
        "storage.max_image_megapixels",
      ]);
      return { asset, maxMegapixels: settings["storage.max_image_megapixels"] };
    },
  );
  if (!claimed) return { status: "SKIPPED" };
  const { asset } = claimed;
  const purpose = asset.purpose as MediaPurpose;
  const target = verifiedKey(workspaceId, asset.id);
  const written: string[] = [];

  try {
    const inspected = await inspectObject({
      key: asset.objectKey,
      extension: asset.extension,
      group: asset.formatGroup as FormatGroup,
      purpose,
      expectedBytes: Number(asset.expectedBytes ?? -1n),
      maxMegapixels: claimed.maxMegapixels,
    });
    if (inspected.output)
      await putObject(target, inspected.output, inspected.detectedMime);
    else await copyObject(asset.objectKey, target, inspected.detectedMime);
    written.push(target);
    const thumb = inspected.thumbnail
      ? { id: createId(), ...inspected.thumbnail }
      : null;
    if (thumb) {
      await putObject(
        verifiedKey(workspaceId, thumb.id),
        thumb.body,
        THUMB_MIME,
      );
      written.push(verifiedKey(workspaceId, thumb.id));
    }
    const done = await markReady({
      workspaceId,
      requestId,
      assetId: asset.id,
      purpose,
      uploaderId: asset.createdById,
      target,
      inspected,
      thumb,
    });
    if (!done) {
      // Bị hủy/đổi trạng thái trong lúc xử lý: dọn bản đã ghi.
      await Promise.all(
        written.map((key) => deleteObject(key).catch(() => undefined)),
      );
      return { status: "SKIPPED" };
    }
    if (thumb && !done.thumbCharged)
      await deleteObject(verifiedKey(workspaceId, thumb.id)).catch(
        () => undefined,
      );
    await deleteObject(asset.objectKey).catch(() => undefined);
    return { status: "READY", assetId: asset.id };
  } catch (error) {
    await Promise.all(
      written.map((key) => deleteObject(key).catch(() => undefined)),
    );
    if (error instanceof VerifyRejection) {
      await markRejected({
        workspaceId,
        requestId,
        assetId: asset.id,
        purpose,
        uploaderId: asset.createdById,
        code: error.code,
      });
      await deleteObject(asset.objectKey).catch(() => undefined);
      return { status: "REJECTED", assetId: asset.id, code: error.code };
    }
    const attempt = asset.failureCount + 1;
    if (attempt >= M04_LIMITS.processingRetriesMax) {
      await markRejected({
        workspaceId,
        requestId,
        assetId: asset.id,
        purpose,
        uploaderId: asset.createdById,
        code: "PROCESSING_FAILED",
      });
      await deleteObject(asset.objectKey).catch(() => undefined);
      return {
        status: "REJECTED",
        assetId: asset.id,
        code: "PROCESSING_FAILED",
      };
    }
    await m04SystemWorkspaceTransaction(workspaceId, requestId, async (tx) => {
      const now = await dbNow(tx);
      await tx.mediaAsset.updateMany({
        where: { id: asset.id, workspaceId, status: "SCANNING" },
        data: {
          status: "FAILED",
          failureCount: attempt,
          nextAttemptAt: new Date(now.getTime() + retryDelayMs(attempt)),
        },
      });
    });
    return { status: "FAILED", assetId: asset.id, attempt };
  }
}

async function markReady(input: {
  workspaceId: string;
  requestId: string;
  assetId: string;
  purpose: MediaPurpose;
  uploaderId: string | null;
  target: string;
  inspected: Inspected;
  thumb: ({ id: string } & Thumbnail) | null;
}) {
  const { workspaceId, requestId, assetId, inspected } = input;
  return m04SystemWorkspaceTransaction(workspaceId, requestId, async (tx) => {
    const now = await dbNow(tx);
    const moved = await tx.mediaAsset.updateMany({
      where: { id: assetId, workspaceId, status: "SCANNING" },
      data: {
        status: "READY",
        derivedObjectKey: input.target,
        detectedMime: inspected.detectedMime,
        bytes: BigInt(inspected.bytes),
        checksumSha256: inspected.checksumSha256,
        width: inspected.width,
        height: inspected.height,
        scanResult: SCAN_SKIPPED,
        rejectionCode: null,
        readyAt: now,
        nextAttemptAt: null,
      },
    });
    if (!moved.count) return null;
    await settleBytes(tx, {
      workspaceId,
      assetId,
      purpose: input.purpose,
      bytes: BigInt(inspected.bytes),
    });
    let thumbCharged = false;
    if (input.thumb) {
      const bytes = BigInt(input.thumb.body.length);
      thumbCharged = await chargeDerivedBytes(tx, {
        workspaceId,
        purpose: "DOCUMENT_THUMB",
        bytes,
      });
      if (thumbCharged)
        await tx.mediaAsset.create({
          data: {
            id: input.thumb.id,
            workspaceId,
            purpose: "DOCUMENT_THUMB",
            status: "READY",
            objectKey: verifiedKey(workspaceId, input.thumb.id),
            // Key phục vụ (`serve.ts` chỉ đọc `derivedObjectKey`).
            derivedObjectKey: verifiedKey(workspaceId, input.thumb.id),
            extension: "webp",
            declaredMime: THUMB_MIME,
            detectedMime: THUMB_MIME,
            bytes,
            checksumSha256: createHash("sha256")
              .update(input.thumb.body)
              .digest("hex"),
            width: input.thumb.width,
            height: input.thumb.height,
            expectedBytes: bytes,
            formatGroup: "IMAGE",
            parentAssetId: assetId,
            scanResult: SCAN_SKIPPED,
            readyAt: now,
            createdById: input.uploaderId,
          },
        });
    }
    await objectHooks(input.purpose).onReady?.(tx, {
      workspaceId,
      assetId,
      purpose: input.purpose,
      uploaderId: input.uploaderId,
      requestId,
    });
    await writeOutbox(tx, {
      type: M04_EVENTS.objectReady,
      dedupeKey: `${M04_EVENTS.objectReady}:${assetId}`,
      payload: { assetId, workspaceId },
    });
    return { thumbCharged };
  });
}

async function markRejected(input: {
  workspaceId: string;
  requestId: string;
  assetId: string;
  purpose: MediaPurpose;
  uploaderId: string | null;
  code: string;
}) {
  const { workspaceId, requestId, assetId, code } = input;
  await m04SystemWorkspaceTransaction(workspaceId, requestId, async (tx) => {
    const moved = await tx.mediaAsset.updateMany({
      where: { id: assetId, workspaceId, status: "SCANNING" },
      data: { status: "REJECTED", rejectionCode: code, nextAttemptAt: null },
    });
    if (!moved.count) return;
    await releaseReservation(tx, workspaceId, assetId);
    await objectHooks(input.purpose).onRejected?.(tx, {
      workspaceId,
      assetId,
      purpose: input.purpose,
      uploaderId: input.uploaderId,
      requestId,
      code,
    });
    await writeOutbox(tx, {
      type: M04_EVENTS.objectRejected,
      dedupeKey: `${M04_EVENTS.objectRejected}:${assetId}`,
      payload: {
        workspaceId,
        assetId,
        purpose: input.purpose,
        uploaderId: input.uploaderId,
        code,
      },
    });
    await writeAudit(tx, {
      action: "storage.object.rejected",
      targetType: "MediaAsset",
      targetId: assetId,
      workspaceId,
      after: { code },
      requestId,
    });
  });
}
