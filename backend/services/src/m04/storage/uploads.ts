/**
 * Tải lên M04 (thiết kế 8.1, 8.2): dự trữ quota → URL ký (một phần hoặc
 * multipart 10 MB) → hoàn tất (kiểm byte) → `UPLOADED` + outbox cho worker xác
 * minh. Không bao giờ `READY` ở đây.
 */
import {
  checkExtension,
  completeUploadSchema,
  DomainError,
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
import {
  createId,
  writeAudit,
  writeOutbox,
  type M01Actor,
} from "../../m01/shared";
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

type Tx = Prisma.TransactionClient;

export type UploadScope = {
  tx: Tx;
  workspaceId: string;
  /**
   * Chạy phần ghi `MediaAsset`/quota/dự trữ. Giáo viên có quyền trực tiếp;
   * học viên không có (M04-D08) nên phiên của học viên mượn ngữ cảnh worker
   * cho đúng đoạn này, trong cùng transaction.
   */
  storage: <T>(work: () => Promise<T>) => Promise<T>;
};

/**
 * Ai đang tải và được chạm vào đối tượng nào (F-05). Cùng một pipeline cho
 * giáo viên (`teacherUploads`) và học viên (`m05/shared/files.ts`); khác nhau
 * chỉ ở cách mở transaction, mục đích cho phép và chủ của lượt tải.
 */
export type UploadSession = {
  actor: M01Actor;
  purposes: readonly M04UploadPurpose[];
  /** Chỉ thấy lượt do chính mình tạo. */
  ownOnly: boolean;
  run: <T>(
    options: { write: boolean },
    work: (scope: UploadScope) => Promise<T>,
  ) => Promise<T>;
};

/** Mục đích giáo viên tải lên qua `/api/m04/uploads`. */
const TEACHER_PURPOSES = ["DOCUMENT_FILE", "GRADE_FILE"] as const;

function teacherUploads(actor: M02Actor): UploadSession {
  return {
    actor,
    purposes: TEACHER_PURPOSES,
    ownOnly: false,
    run: (options, work) =>
      teacherTransaction(actor, options, ({ tx, workspaceId }) =>
        work({ tx, workspaceId, storage: (inner) => inner() }),
      ),
  };
}

function partCountOf(bytes: bigint) {
  return Number(
    (bytes + BigInt(M04_LIMITS.multipartPartBytes) - 1n) /
      BigInt(M04_LIMITS.multipartPartBytes),
  );
}

async function loadUpload(
  session: UploadSession,
  { tx, workspaceId, storage }: UploadScope,
  uploadId: string,
) {
  const asset = await storage(() =>
    tx.mediaAsset.findFirst({
      where: {
        id: uploadId,
        workspaceId,
        purpose: { in: [...session.purposes] },
        status: { not: "DELETED" },
        ...(session.ownOnly ? { createdById: session.actor.id } : {}),
      },
      include: { reservation: true },
    }),
  );
  if (!asset) throw m04Error("UPLOAD_NOT_FOUND");
  return asset;
}

export async function createUploadIn(
  session: UploadSession,
  rawInput: unknown,
): Promise<UploadTicket> {
  const { actor } = session;
  const input = createUploadSchema.parse(rawInput);
  const purpose = input.purpose as M04UploadPurpose;
  if (!session.purposes.includes(purpose))
    throw new DomainError("FORBIDDEN", undefined, 403);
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

  const reserved = await session.run(
    { write: true },
    async ({ tx, workspaceId, storage }) => {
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
      const id = createId();
      const key = uploadKey(workspaceId, id);
      const expiresAt = new Date(
        now.getTime() + settings["storage.reservation_ttl_hours"] * 3_600_000,
      );
      await storage(async () => {
        await reserveBytes(tx, workspaceId, bytes);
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
    await session.run({ write: true }, ({ tx, workspaceId, storage }) =>
      storage(() =>
        tx.mediaAsset.updateMany({
          where: { id: reserved.id, workspaceId, status: "PENDING" },
          data: { multipartUploadId },
        }),
      ),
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
    await cancelUploadIn(session, reserved.id).catch(() => undefined);
    throw error;
  }
}

/** Cấp thêm URL phần cho multipart (chỉ khi dự trữ còn hạn, trong số phần). */
export async function signUploadPartsIn(
  session: UploadSession,
  uploadId: string,
  rawInput: unknown,
) {
  m04IdSchema.parse(uploadId);
  const input = uploadPartsSchema.parse(rawInput);
  const state = await session.run({ write: true }, async (scope) => {
    const { tx } = scope;
    const asset = await loadUpload(session, scope, uploadId);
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
  });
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
export async function completeUploadIn(
  session: UploadSession,
  uploadId: string,
  rawInput: unknown,
) {
  m04IdSchema.parse(uploadId);
  const input = completeUploadSchema.parse(rawInput ?? {});
  const { actor } = session;
  const asset = await session.run({ write: true }, async (scope) => {
    const { tx } = scope;
    const row = await loadUpload(session, scope, uploadId);
    if (
      row.status === "PENDING" &&
      (!row.reservation ||
        row.reservation.status !== "RESERVED" ||
        row.reservation.expiresAt <= (await dbNow(tx)))
    )
      throw m04Error("UPLOAD_EXPIRED");
    return row;
  });
  if (asset.status !== "PENDING") return getUploadStatusIn(session, uploadId);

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
    await rejectBeforeVerify(session, asset.id, "UPLOAD_MISMATCH");
    await deleteObject(asset.objectKey).catch(() => undefined);
    throw m04Error("UPLOAD_MISMATCH", {
      expectedBytes: Number(expected),
      actualBytes: head.bytes,
    });
  }
  await session.run({ write: true }, async ({ tx, workspaceId, storage }) => {
    const moved = await storage(() =>
      tx.mediaAsset.updateMany({
        where: { id: asset.id, workspaceId, status: "PENDING" },
        data: { status: "UPLOADED", nextAttemptAt: null },
      }),
    );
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
  });
  return getUploadStatusIn(session, uploadId);
}

/** Đánh dấu `REJECTED` trước bước xác minh và trả dự trữ. */
async function rejectBeforeVerify(
  session: UploadSession,
  assetId: string,
  code: string,
) {
  const { actor } = session;
  await session.run({ write: true }, async ({ tx, workspaceId, storage }) => {
    const moved = await storage(async () => {
      const changed = await tx.mediaAsset.updateMany({
        where: { id: assetId, workspaceId, status: "PENDING" },
        data: { status: "REJECTED", rejectionCode: code },
      });
      if (changed.count) await releaseReservation(tx, workspaceId, assetId);
      return changed;
    });
    if (!moved.count) return;
    await writeAudit(tx, {
      actorId: actor.id,
      action: "storage.upload.rejected",
      targetType: "MediaAsset",
      targetId: assetId,
      workspaceId,
      after: { code },
      requestId: actor.requestId,
    });
  });
}

/** Hủy lượt tải lên còn `PENDING`: hủy multipart, xóa object, trả dự trữ. */
export async function cancelUploadIn(session: UploadSession, uploadId: string) {
  m04IdSchema.parse(uploadId);
  const { actor } = session;
  const asset = await session.run({ write: false }, (scope) =>
    loadUpload(session, scope, uploadId),
  );
  if (asset.status !== "PENDING") return getUploadStatusIn(session, uploadId);
  if (asset.multipartUploadId)
    await abortMultipart(asset.objectKey, asset.multipartUploadId);
  await deleteObject(asset.objectKey);
  await session.run({ write: false }, async ({ tx, workspaceId, storage }) => {
    const now = await dbNow(tx);
    const moved = await storage(async () => {
      const changed = await tx.mediaAsset.updateMany({
        where: { id: asset.id, workspaceId, status: "PENDING" },
        data: { status: "DELETED", deletedAt: now },
      });
      if (!changed.count) return changed;
      await releaseReservation(tx, workspaceId, asset.id);
      // Cùng ngữ cảnh với lượt hết hạn do worker dọn, để móc chỉ có một cách chạy.
      await objectHooks(asset.purpose).onCancelled?.(tx, {
        workspaceId,
        assetId: asset.id,
        purpose: asset.purpose,
        uploaderId: asset.createdById,
        requestId: actor.requestId,
      });
      return changed;
    });
    if (!moved.count) return;
    await writeAudit(tx, {
      actorId: actor.id,
      action: "storage.upload.cancelled",
      targetType: "MediaAsset",
      targetId: asset.id,
      workspaceId,
      requestId: actor.requestId,
    });
  });
  return { uploadId: asset.id, cancelled: true };
}

/** Trạng thái để khay tải lên hỏi lại (không lộ key/URL). */
export async function getUploadStatusIn(
  session: UploadSession,
  uploadId: string,
): Promise<UploadStatusView> {
  m04IdSchema.parse(uploadId);
  return session.run({ write: false }, async (scope) => {
    const { tx, workspaceId } = scope;
    const asset = await loadUpload(session, scope, uploadId);
    const version =
      asset.purpose === "DOCUMENT_FILE"
        ? await tx.documentVersion.findFirst({
            where: { workspaceId, assetId: asset.id },
            select: { id: true, documentId: true },
          })
        : null;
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
    };
  });
}

// ---------------------------------------------------------------------------
// Giáo viên (`/api/m04/uploads`)
// ---------------------------------------------------------------------------

export function createUpload(actor: M02Actor, rawInput: unknown) {
  return createUploadIn(teacherUploads(actor), rawInput);
}

export function signUploadParts(
  actor: M02Actor,
  uploadId: string,
  rawInput: unknown,
) {
  return signUploadPartsIn(teacherUploads(actor), uploadId, rawInput);
}

export function completeUpload(
  actor: M02Actor,
  uploadId: string,
  rawInput: unknown,
) {
  return completeUploadIn(teacherUploads(actor), uploadId, rawInput);
}

export function cancelUpload(actor: M02Actor, uploadId: string) {
  return cancelUploadIn(teacherUploads(actor), uploadId);
}

export function getUploadStatus(actor: M02Actor, uploadId: string) {
  return getUploadStatusIn(teacherUploads(actor), uploadId);
}
