/**
 * Tải lên M04 (thiết kế 8.1, 8.2): dự trữ quota → URL ký (một phần hoặc
 * multipart 10 MB) → hoàn tất (kiểm byte) → `UPLOADED` + outbox cho worker xác
 * minh. Không bao giờ `READY` ở đây.
 */
import {
  checkExtension,
  completeUploadSchema,
  createUploadSchema,
  effectiveMaxBytes,
  M04_LIMITS,
  m04IdSchema,
  sanitizeFileName,
  storageDisplayStatus,
  uploadPartsSchema,
  type M04UploadPurpose,
  type UploadStatusView,
  type UploadTicket,
} from "@qllh/domain";
import type { Prisma } from "@qllh/database";
import { createId, writeAudit, writeOutbox } from "../../m01/shared";
import type { M02Actor } from "../../m02/shared";
import {
  dbNow,
  formatMaxBytesKey,
  M04_EVENTS,
  m04Error,
  readM04Settings,
  runPurposeGuard,
  teacherTransaction,
} from "../shared";
import { objectHooks } from "./hooks";
import { releaseReservation, reserveBytes } from "./quota";
import {
  abortMultipart,
  completeMultipart,
  createMultipart,
  deleteObject,
  headObject,
  signPart,
  signSinglePut,
  uploadKey,
} from "./s3";

const M04_PURPOSES = ["DOCUMENT_FILE", "JOURNAL_IMAGE"] as const;

function partCountOf(bytes: bigint) {
  return Number(
    (bytes + BigInt(M04_LIMITS.multipartPartBytes) - 1n) /
      BigInt(M04_LIMITS.multipartPartBytes),
  );
}

async function loadUpload(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  uploadId: string,
) {
  const asset = await tx.mediaAsset.findFirst({
    where: {
      id: uploadId,
      workspaceId,
      purpose: { in: [...M04_PURPOSES] },
      status: { not: "DELETED" },
    },
    include: { reservation: true },
  });
  if (!asset) throw m04Error("UPLOAD_NOT_FOUND");
  return asset;
}

export async function createUpload(
  actor: M02Actor,
  rawInput: unknown,
): Promise<UploadTicket> {
  const input = createUploadSchema.parse(rawInput);
  const purpose = input.purpose as M04UploadPurpose;
  const name = sanitizeFileName(input.name);
  const check = checkExtension(name, purpose);
  if (!check.ok) throw m04Error(check.code);
  const declaredMime =
    typeof rawInput === "object" &&
    rawInput !== null &&
    "declaredMime" in rawInput
      ? input.declaredMime
      : check.mime.split(";", 1)[0]!;
  if (
    declaredMime.split(";", 1)[0]!.trim().toLowerCase() !==
    check.mime.split(";", 1)[0]!.toLowerCase()
  )
    throw m04Error("TYPE_MISMATCH", { reason: "DECLARED_MIME" });
  const bytes = BigInt(input.bytes);

  const reserved = await teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      const settings = await readM04Settings(tx, [
        "storage.reservation_ttl_hours",
        "storage.upload_url_ttl_seconds",
        "storage.multipart_threshold_bytes",
        formatMaxBytesKey(check.group),
      ]);
      const maxBytes = effectiveMaxBytes(
        check.group,
        purpose,
        settings[formatMaxBytesKey(check.group)],
      );
      if (input.bytes > maxBytes)
        throw m04Error("FILE_TOO_LARGE", { maxBytes, group: check.group });
      const now = await dbNow(tx);
      await runPurposeGuard(tx, actor, purpose, {
        workspaceId,
        context: input.context,
        group: check.group,
        bytes: input.bytes,
        now,
      });
      await reserveBytes(tx, workspaceId, bytes);
      const id = createId();
      const key = uploadKey(workspaceId, id);
      const expiresAt = new Date(
        now.getTime() + settings["storage.reservation_ttl_hours"] * 3_600_000,
      );
      await tx.mediaAsset.create({
        data: {
          id,
          workspaceId,
          purpose,
          objectKey: key,
          originalName: name,
          extension: check.extension,
          declaredMime,
          expectedBytes: bytes,
          formatGroup: check.group,
          createdById: actor.id,
        },
      });
      await tx.uploadReservation.create({
        data: { workspaceId, assetId: id, bytes, expiresAt },
      });
      await objectHooks(purpose).onReserved?.(tx, {
        workspaceId,
        assetId: id,
        purpose,
        uploaderId: actor.id,
        requestId: actor.requestId,
        name,
        extension: check.extension,
        bytes: input.bytes,
        context: input.context,
      });
      await writeAudit(tx, {
        actorId: actor.id,
        action: "storage.upload.reserved",
        targetType: "MediaAsset",
        targetId: id,
        workspaceId,
        after: { purpose, bytes: input.bytes, group: check.group },
        requestId: actor.requestId,
      });
      return {
        id,
        key,
        workspaceId,
        expiresAt,
        urlTtl: settings["storage.upload_url_ttl_seconds"],
        multipart: input.bytes >= settings["storage.multipart_threshold_bytes"],
      };
    },
  );

  // Ký URL ngoài transaction. S3 lỗi → trả dự trữ để không giữ chỗ vô ích.
  try {
    if (!reserved.multipart)
      return {
        uploadId: reserved.id,
        mode: "SINGLE",
        expiresAt: reserved.expiresAt.toISOString(),
        url: await signSinglePut({
          key: reserved.key,
          bytes: input.bytes,
          contentType: declaredMime,
          expiresIn: reserved.urlTtl,
        }),
      };
    const multipartUploadId = await createMultipart(reserved.key, declaredMime);
    await teacherTransaction(actor, { write: true }, ({ tx, workspaceId }) =>
      tx.mediaAsset.updateMany({
        where: { id: reserved.id, workspaceId, status: "PENDING" },
        data: { multipartUploadId },
      }),
    );
    const partCount = partCountOf(bytes);
    const first = Array.from(
      { length: Math.min(partCount, M04_LIMITS.multipartPartsPerRequest) },
      (_, index) => index + 1,
    );
    return {
      uploadId: reserved.id,
      mode: "MULTIPART",
      expiresAt: reserved.expiresAt.toISOString(),
      partBytes: M04_LIMITS.multipartPartBytes,
      partCount,
      parts: await Promise.all(
        first.map(async (partNumber) => ({
          partNumber,
          url: await signPart({
            key: reserved.key,
            multipartUploadId,
            partNumber,
            expiresIn: reserved.urlTtl,
          }),
        })),
      ),
    };
  } catch (error) {
    await cancelUpload(actor, reserved.id).catch(() => undefined);
    throw error;
  }
}

/** Cấp thêm URL phần cho multipart (chỉ khi dự trữ còn hạn, trong số phần). */
export async function signUploadParts(
  actor: M02Actor,
  uploadId: string,
  rawInput: unknown,
) {
  m04IdSchema.parse(uploadId);
  const input = uploadPartsSchema.parse(rawInput);
  const state = await teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      const asset = await loadUpload(tx, workspaceId, uploadId);
      const now = await dbNow(tx);
      if (
        asset.status !== "PENDING" ||
        !asset.multipartUploadId ||
        !asset.reservation ||
        asset.reservation.status !== "RESERVED"
      )
        throw m04Error("UPLOAD_EXPIRED");
      if (asset.reservation.expiresAt <= now) throw m04Error("UPLOAD_EXPIRED");
      const settings = await readM04Settings(tx, [
        "storage.upload_url_ttl_seconds",
      ]);
      return {
        key: asset.objectKey,
        multipartUploadId: asset.multipartUploadId,
        partCount: partCountOf(asset.expectedBytes ?? 0n),
        ttl: settings["storage.upload_url_ttl_seconds"],
      };
    },
  );
  const numbers = [...new Set(input.partNumbers)];
  if (numbers.some((n) => n > state.partCount))
    throw m04Error("UPLOAD_MISMATCH", { partCount: state.partCount });
  return {
    parts: await Promise.all(
      numbers.map(async (partNumber) => ({
        partNumber,
        url: await signPart({
          key: state.key,
          multipartUploadId: state.multipartUploadId,
          partNumber,
          expiresIn: state.ttl,
        }),
      })),
    ),
  };
}

/**
 * Hoàn tất (8.2). Idempotent: gọi lại khi đã qua `PENDING` trả trạng thái hiện
 * tại. Byte thực khác byte khai báo → `REJECTED UPLOAD_MISMATCH`, xóa object.
 */
export async function completeUpload(
  actor: M02Actor,
  uploadId: string,
  rawInput: unknown,
) {
  m04IdSchema.parse(uploadId);
  const input = completeUploadSchema.parse(rawInput ?? {});
  const asset = await teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      const row = await loadUpload(tx, workspaceId, uploadId);
      if (
        row.status === "PENDING" &&
        (!row.reservation ||
          row.reservation.status !== "RESERVED" ||
          row.reservation.expiresAt <= (await dbNow(tx)))
      )
        throw m04Error("UPLOAD_EXPIRED");
      return row;
    },
  );
  if (asset.status !== "PENDING") return getUploadStatus(actor, uploadId);

  const expected = asset.expectedBytes ?? 0n;
  if (asset.multipartUploadId) {
    const parts = [...(input.parts ?? [])].sort(
      (a, b) => a.partNumber - b.partNumber,
    );
    const count = partCountOf(expected);
    const complete =
      parts.length === count &&
      parts.every((part, index) => part.partNumber === index + 1);
    if (!complete) throw m04Error("UPLOAD_MISMATCH", { partCount: count });
    try {
      await completeMultipart({
        key: asset.objectKey,
        multipartUploadId: asset.multipartUploadId,
        parts,
      });
    } catch {
      // Phần thiếu/ETag sai: có thể đã hoàn tất ở lần gọi trước → HEAD quyết định.
    }
  }
  const head = await headObject(asset.objectKey);
  if (!head) throw m04Error("UPLOAD_MISMATCH", { reason: "MISSING" });
  if (BigInt(head.bytes) !== expected) {
    await rejectBeforeVerify(actor, asset.id, "UPLOAD_MISMATCH");
    await deleteObject(asset.objectKey).catch(() => undefined);
    throw m04Error("UPLOAD_MISMATCH", {
      expectedBytes: Number(expected),
      actualBytes: head.bytes,
    });
  }
  await teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      const moved = await tx.mediaAsset.updateMany({
        where: { id: asset.id, workspaceId, status: "PENDING" },
        data: { status: "UPLOADED", nextAttemptAt: null },
      });
      if (!moved.count) return;
      await writeOutbox(tx, {
        type: M04_EVENTS.objectUploaded,
        dedupeKey: `${M04_EVENTS.objectUploaded}:${asset.id}`,
        payload: { assetId: asset.id, workspaceId },
      });
      await writeAudit(tx, {
        actorId: actor.id,
        action: "storage.upload.completed",
        targetType: "MediaAsset",
        targetId: asset.id,
        workspaceId,
        after: { bytes: head.bytes },
        requestId: actor.requestId,
      });
    },
  );
  return getUploadStatus(actor, uploadId);
}

/** Đánh dấu `REJECTED` trước bước xác minh và trả dự trữ. */
async function rejectBeforeVerify(
  actor: M02Actor,
  assetId: string,
  code: string,
) {
  await teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      const moved = await tx.mediaAsset.updateMany({
        where: { id: assetId, workspaceId, status: "PENDING" },
        data: { status: "REJECTED", rejectionCode: code },
      });
      if (!moved.count) return;
      await releaseReservation(tx, workspaceId, assetId);
      await writeAudit(tx, {
        actorId: actor.id,
        action: "storage.upload.rejected",
        targetType: "MediaAsset",
        targetId: assetId,
        workspaceId,
        after: { code },
        requestId: actor.requestId,
      });
    },
  );
}

/** Hủy lượt tải lên còn `PENDING`: hủy multipart, xóa object, trả dự trữ. */
export async function cancelUpload(actor: M02Actor, uploadId: string) {
  m04IdSchema.parse(uploadId);
  const asset = await teacherTransaction(
    actor,
    { write: false },
    ({ tx, workspaceId }) => loadUpload(tx, workspaceId, uploadId),
  );
  if (asset.status !== "PENDING") return getUploadStatus(actor, uploadId);
  if (asset.multipartUploadId)
    await abortMultipart(asset.objectKey, asset.multipartUploadId);
  await deleteObject(asset.objectKey);
  await teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const moved = await tx.mediaAsset.updateMany({
        where: { id: asset.id, workspaceId, status: "PENDING" },
        data: { status: "DELETED", deletedAt: await dbNow(tx) },
      });
      if (!moved.count) return;
      await releaseReservation(tx, workspaceId, asset.id);
      await objectHooks(asset.purpose).onCancelled?.(tx, {
        workspaceId,
        assetId: asset.id,
        purpose: asset.purpose,
        uploaderId: asset.createdById,
        requestId: actor.requestId,
      });
      await writeAudit(tx, {
        actorId: actor.id,
        action: "storage.upload.cancelled",
        targetType: "MediaAsset",
        targetId: asset.id,
        workspaceId,
        requestId: actor.requestId,
      });
    },
  );
  return { uploadId: asset.id, cancelled: true };
}

/** Trạng thái để khay tải lên hỏi lại (không lộ key/URL). */
export async function getUploadStatus(
  actor: M02Actor,
  uploadId: string,
): Promise<UploadStatusView> {
  m04IdSchema.parse(uploadId);
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const asset = await loadUpload(tx, workspaceId, uploadId);
      const [version, image] = await Promise.all([
        tx.documentVersion.findFirst({
          where: { workspaceId, assetId: asset.id },
          select: { id: true, documentId: true },
        }),
        tx.journalImage.findFirst({
          where: { workspaceId, assetId: asset.id },
          select: { id: true },
        }),
      ]);
      return {
        uploadId: asset.id,
        status: storageDisplayStatus(asset.status),
        rejectionCode: asset.status === "REJECTED" ? asset.rejectionCode : null,
        bytes:
          asset.bytes !== null
            ? Number(asset.bytes)
            : asset.expectedBytes !== null
              ? Number(asset.expectedBytes)
              : null,
        documentId: version?.documentId ?? null,
        versionId: version?.id ?? null,
        imageId: image?.id ?? null,
      };
    },
  );
}
