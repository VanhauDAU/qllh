import { connect } from "node:net";
import { createHash, randomUUID } from "node:crypto";
import {
  GetObjectCommand,
  DeleteObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
} from "@aws-sdk/client-s3";
import sharp from "sharp";
import {
  actorTransaction,
  db,
  type Prisma,
  systemTransaction,
} from "@qllh/database";
import { avatarUploadSchema, DomainError, M01_LIMITS } from "@qllh/domain";
import { createStorageClient, signStorageUrl } from "../storage-presign";
import { type M01Actor, writeAudit, writeOutbox } from "./shared";

const mediaStorage = createStorageClient(
  process.env.S3_ENDPOINT ?? "http://localhost:9000",
);
const mediaBucket = process.env.S3_BUCKET ?? "qllh-private";

class ScanUnavailableError extends Error {}

export const VIRUS_SCAN_SETTING = "media.virus_scan_enabled";
/** Ghi vào `scanResult` khi Admin đã tắt quét virus lúc ảnh được xử lý. */
export const SCAN_SKIPPED = "SKIPPED_SCAN_DISABLED";

/**
 * Triển khai không có máy quét (quyết định của chủ dự án 09/12/2026, ADR 0005):
 * chỉ khi đặt tường minh `VIRUS_SCANNER=none`. Thiếu biến hoặc giá trị khác
 * đều coi là có ClamAV để không vô tình bỏ qua quét.
 */
export function isScannerDeployed() {
  return process.env.VIRUS_SCANNER?.trim().toLowerCase() !== "none";
}

/**
 * Admin có thể tắt quét virus (ADMIN-017). Mặc định bật; đọc lỗi hoặc giá trị
 * lạ đều coi là bật để không vô tình bỏ qua quét. Triển khai không có máy quét
 * thì luôn tắt, bất kể công tắc.
 */
export async function isVirusScanEnabled() {
  if (!isScannerDeployed()) return false;
  try {
    const setting = await db.systemSettingOverride.findFirst({
      where: { key: VIRUS_SCAN_SETTING, scope: "SYSTEM", scopeId: null },
      select: { value: true },
    });
    return setting?.value !== false;
  } catch {
    return true;
  }
}

/** Trạng thái máy quét cho trang Admin; không ném lỗi. */
export async function getScannerStatus(): Promise<
  "ok" | "unreachable" | "not_configured" | "not_deployed"
> {
  if (!isScannerDeployed()) return "not_deployed";
  if (!process.env.CLAMAV_HOST) return "not_configured";
  try {
    await scannerReady();
    return "ok";
  } catch {
    return "unreachable";
  }
}

/** Quét nếu đang bật; trả về kết quả ghi vào `scanResult`. */
async function scanIfEnabled(bytes: Buffer) {
  if (!(await isVirusScanEnabled())) return SCAN_SKIPPED;
  await scanWithClamAv(bytes);
  return "CLEAN";
}

export async function scannerReady() {
  const host = process.env.CLAMAV_HOST;
  if (!host) throw new Error("CLAMAV_HOST is not configured");
  const port = Number(process.env.CLAMAV_PORT ?? 3310);
  await new Promise<void>((resolve, reject) => {
    const socket = connect({ host, port });
    const timer = setTimeout(() => {
      socket.destroy();
      reject(new Error("ClamAV readiness timeout"));
    }, 3000);
    socket.once("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    socket.once("data", (chunk) => {
      clearTimeout(timer);
      socket.end();
      if (chunk.toString("utf8").includes("PONG")) resolve();
      else reject(new Error("Unexpected ClamAV readiness response"));
    });
    socket.once("connect", () => socket.write("zPING\0"));
  });
}

export async function createAvatarUpload(actor: M01Actor, rawInput: unknown) {
  const input = avatarUploadSchema.parse(rawInput);
  const id = randomUUID();
  const objectKey = `quarantine/avatar/${actor.id}/${id}.${input.extension}`;
  await actorTransaction(actor, async (tx) => {
    await tx.mediaAsset.create({
      data: {
        id,
        ownerUserId: actor.id,
        purpose: "AVATAR",
        objectKey,
        originalName: input.originalName,
        extension: input.extension,
        declaredMime: input.declaredMime,
        bytes: BigInt(input.bytes),
      },
    });
    await writeAudit(tx, {
      actorId: actor.id,
      action: "avatar.upload.reserved",
      targetType: "MediaAsset",
      targetId: id,
      requestId: actor.requestId,
    });
  });
  const uploadUrl = await signStorageUrl(
    new PutObjectCommand({
      Bucket: mediaBucket,
      Key: objectKey,
      ContentType: input.declaredMime,
      ContentLength: input.bytes,
      Metadata: { purpose: "avatar", owner: actor.id },
    }),
    300,
  );
  return { id, uploadUrl, expiresInSeconds: 300 };
}

export async function completeAvatarUpload(actor: M01Actor, assetId: string) {
  const asset = await actorTransaction(actor, (tx) =>
    tx.mediaAsset.findFirst({
      where: {
        id: assetId,
        ownerUserId: actor.id,
        purpose: "AVATAR",
        status: "PENDING",
      },
    }),
  );
  if (!asset) throw new DomainError("MEDIA_ASSET_NOT_FOUND", undefined, 404);
  const head = await mediaStorage.send(
    new HeadObjectCommand({ Bucket: mediaBucket, Key: asset.objectKey }),
  );
  const bytes = Number(head.ContentLength ?? 0);
  if (bytes <= 0 || bytes > M01_LIMITS.avatarBytes) {
    await actorTransaction(actor, (tx) =>
      tx.mediaAsset.update({
        where: { id: asset.id },
        data: { status: "REJECTED", rejectionCode: "INVALID_SIZE" },
      }),
    );
    throw new DomainError("INVALID_SIZE", undefined, 400);
  }
  return actorTransaction(actor, async (tx) => {
    const updated = await tx.mediaAsset.update({
      where: { id: asset.id },
      data: { status: "UPLOADED", bytes: BigInt(bytes) },
    });
    await writeOutbox(tx, {
      type: "media.avatar.uploaded",
      dedupeKey: `avatar-uploaded:${asset.id}`,
      // Worker không có phiên người dùng: chuyển chủ sở hữu để đọc ảnh dưới RLS.
      payload: {
        assetId: asset.id,
        ownerUserId: actor.id,
        ownerRole: actor.role,
      },
    });
    return updated;
  });
}

export async function createSupportAttachmentUpload(
  actor: M01Actor,
  rawInput: unknown,
) {
  const input = avatarUploadSchema.parse(rawInput);
  if (input.bytes > M01_LIMITS.supportImageBytes)
    throw new DomainError("INVALID_SIZE", undefined, 400);
  const id = randomUUID();
  const objectKey = `quarantine/support/${actor.id}/${id}.${input.extension}`;
  await actorTransaction(actor, (tx) =>
    tx.mediaAsset.create({
      data: {
        id,
        ownerUserId: actor.id,
        purpose: "SUPPORT_ATTACHMENT",
        objectKey,
        originalName: input.originalName,
        extension: input.extension,
        declaredMime: input.declaredMime,
        bytes: BigInt(input.bytes),
      },
    }),
  );
  const uploadUrl = await signStorageUrl(
    new PutObjectCommand({
      Bucket: mediaBucket,
      Key: objectKey,
      ContentType: input.declaredMime,
      ContentLength: input.bytes,
      Metadata: { purpose: "support", owner: actor.id },
    }),
    300,
  );
  return { id, uploadUrl, expiresInSeconds: 300 };
}

export async function completeSupportAttachmentUpload(
  actor: M01Actor,
  assetId: string,
) {
  const asset = await actorTransaction(actor, (tx) =>
    tx.mediaAsset.findFirst({
      where: {
        id: assetId,
        ownerUserId: actor.id,
        purpose: "SUPPORT_ATTACHMENT",
        status: "PENDING",
      },
    }),
  );
  if (!asset) throw new DomainError("MEDIA_ASSET_NOT_FOUND", undefined, 404);
  const head = await mediaStorage.send(
    new HeadObjectCommand({ Bucket: mediaBucket, Key: asset.objectKey }),
  );
  const bytes = Number(head.ContentLength ?? 0);
  if (bytes <= 0 || bytes > M01_LIMITS.supportImageBytes)
    throw new DomainError("INVALID_SIZE", undefined, 400);
  return actorTransaction(actor, async (tx) => {
    const updated = await tx.mediaAsset.update({
      where: { id: asset.id },
      data: { status: "UPLOADED", bytes: BigInt(bytes) },
    });
    await writeOutbox(tx, {
      type: "media.support.uploaded",
      dedupeKey: `support-uploaded:${asset.id}`,
      // Worker không có phiên người dùng: chuyển chủ sở hữu để đọc ảnh dưới RLS.
      payload: {
        assetId: asset.id,
        ownerUserId: actor.id,
        ownerRole: actor.role,
      },
    });
    return updated;
  });
}

export async function getOwnMediaAsset(actor: M01Actor, assetId: string) {
  return actorTransaction(actor, (tx) =>
    tx.mediaAsset.findFirst({
      where: { id: assetId, ownerUserId: actor.id },
      select: { id: true, purpose: true, status: true, rejectionCode: true },
    }),
  );
}

export async function createMediaDownloadUrl(actor: M01Actor, assetId: string) {
  const asset = await actorTransaction(actor, (tx) =>
    tx.mediaAsset.findFirst({
      where: { id: assetId, status: "READY" },
      select: {
        id: true,
        purpose: true,
        ownerUserId: true,
        derivedObjectKey: true,
      },
    }),
  );
  if (!asset?.derivedObjectKey)
    throw new DomainError("MEDIA_ASSET_NOT_FOUND", undefined, 404);
  if (actor.role !== "ADMIN" && asset.ownerUserId !== actor.id)
    throw new DomainError("FORBIDDEN", undefined, 403);
  const downloadUrl = await signStorageUrl(
    new GetObjectCommand({ Bucket: mediaBucket, Key: asset.derivedObjectKey }),
    60,
  );
  return {
    assetId: asset.id,
    purpose: asset.purpose,
    downloadUrl,
    expiresInSeconds: 60,
  };
}

async function scanWithClamAv(buffer: Buffer) {
  const host = process.env.CLAMAV_HOST;
  if (!host)
    throw new ScanUnavailableError(
      "CLAMAV_HOST is required before media can become READY",
    );
  const port = Number(process.env.CLAMAV_PORT ?? 3310);
  return new Promise<void>((resolve, reject) => {
    const socket = connect({ host, port });
    const response: Buffer[] = [];
    socket.once("error", (error) =>
      reject(new ScanUnavailableError(error.message)),
    );
    socket.on("data", (chunk) => response.push(Buffer.from(chunk)));
    socket.once("close", () => {
      const message = Buffer.concat(response).toString("utf8");
      if (message.includes("OK")) resolve();
      else if (message.includes("FOUND")) reject(new Error("MALWARE_DETECTED"));
      else
        reject(
          new ScanUnavailableError(
            `Scanner response: ${message.slice(0, 120)}`,
          ),
        );
    });
    socket.once("connect", () => {
      socket.write("zINSTREAM\0");
      const size = Buffer.alloc(4);
      size.writeUInt32BE(buffer.length);
      socket.write(size);
      socket.write(buffer);
      socket.write(Buffer.alloc(4));
      socket.end();
    });
  });
}

/** Chủ sở hữu ảnh do sự kiện outbox chuyển sang; worker đọc ảnh dưới quyền người này. */
export type MediaJobOwner = {
  ownerUserId: string;
  ownerRole: M01Actor["role"];
};

async function findOwnedAsset(assetId: string, owner: MediaJobOwner) {
  return actorTransaction(
    {
      id: owner.ownerUserId,
      role: owner.ownerRole,
      requestId: `media-${assetId}`,
    },
    (tx) =>
      tx.mediaAsset.findFirst({
        where: { id: assetId, ownerUserId: owner.ownerUserId },
        include: { ownerUser: { select: { role: true } } },
      }),
  );
}

export async function processAvatarAsset(
  assetId: string,
  owner: MediaJobOwner,
) {
  const asset = await findOwnedAsset(assetId, owner);
  if (!asset || asset.purpose !== "AVATAR" || asset.status !== "UPLOADED")
    return;
  if (!asset.ownerUserId || !asset.ownerUser)
    throw new Error("Avatar owner is missing");
  const actor: M01Actor = {
    id: asset.ownerUserId,
    role: asset.ownerUser.role,
    requestId: `media-${asset.id}`,
  };
  // Nhận việc nguyên tử: job lặp hoặc hai worker không xử lý cùng một ảnh.
  const claimed = await actorTransaction(actor, (tx) =>
    tx.mediaAsset.updateMany({
      where: { id: asset.id, status: "UPLOADED" },
      data: { status: "SCANNING" },
    }),
  );
  if (claimed.count === 0) return;
  try {
    const object = await mediaStorage.send(
      new GetObjectCommand({ Bucket: mediaBucket, Key: asset.objectKey }),
    );
    const bytes = Buffer.from(await object.Body!.transformToByteArray());
    if (bytes.length > M01_LIMITS.avatarBytes) throw new Error("INVALID_SIZE");
    const scanResult = await scanIfEnabled(bytes);
    const checksumSha256 = createHash("sha256").update(bytes).digest("hex");
    const image = sharp(bytes, { failOn: "warning" }).rotate();
    const metadata = await image.metadata();
    if (!metadata.format || !["jpeg", "png", "webp"].includes(metadata.format))
      throw new Error("INVALID_IMAGE_SIGNATURE");
    const expectedFormat = ["jpg", "jpeg"].includes(asset.extension)
      ? "jpeg"
      : asset.extension;
    if (metadata.format !== expectedFormat)
      throw new Error("MIME_SIGNATURE_MISMATCH");
    const output = await image
      .resize(512, 512, { fit: "cover", withoutEnlargement: true })
      .webp({ quality: 86 })
      .toBuffer();
    const derivedMetadata = await sharp(output).metadata();
    const derivedObjectKey = `ready/avatar/${asset.ownerUserId}/${asset.id}.webp`;
    await mediaStorage.send(
      new PutObjectCommand({
        Bucket: mediaBucket,
        Key: derivedObjectKey,
        Body: output,
        ContentType: "image/webp",
        CacheControl: "private, no-store",
      }),
    );
    await actorTransaction(actor, async (tx) => {
      const profile = await tx.userProfile.findUnique({
        where: { userId: asset.ownerUserId! },
      });
      const oldAvatarId = profile?.avatarAssetId;
      await tx.mediaAsset.update({
        where: { id: asset.id },
        data: {
          status: "READY",
          derivedObjectKey,
          detectedMime: "image/webp",
          bytes: BigInt(output.length),
          width: derivedMetadata.width,
          height: derivedMetadata.height,
          scanResult,
          checksumSha256,
          readyAt: new Date(),
        },
      });
      await tx.userProfile.upsert({
        where: { userId: asset.ownerUserId! },
        create: { userId: asset.ownerUserId!, avatarAssetId: asset.id },
        update: { avatarAssetId: asset.id },
      });
      if (oldAvatarId && oldAvatarId !== asset.id)
        await tx.mediaAsset.updateMany({
          where: { id: oldAvatarId, ownerUserId: asset.ownerUserId },
          data: { status: "ORPHANED" },
        });
      await writeAudit(tx, {
        actorId: asset.ownerUserId!,
        action: "avatar.updated",
        targetType: "MediaAsset",
        targetId: asset.id,
        before: oldAvatarId ? { avatarAssetId: oldAvatarId } : undefined,
        after: { avatarAssetId: asset.id },
        requestId: actor.requestId,
      });
    });
  } catch (error) {
    await actorTransaction(actor, (tx) =>
      tx.mediaAsset.update({
        where: { id: asset.id },
        data: {
          status:
            error instanceof ScanUnavailableError ? "UPLOADED" : "REJECTED",
          rejectionCode:
            error instanceof ScanUnavailableError
              ? "SCAN_UNAVAILABLE"
              : error instanceof Error
                ? error.message.slice(0, 100)
                : "SCAN_FAILED",
        },
      }),
    );
    throw error;
  }
}

export async function processSupportAsset(
  assetId: string,
  owner: MediaJobOwner,
) {
  const asset = await findOwnedAsset(assetId, owner);
  if (
    !asset ||
    asset.purpose !== "SUPPORT_ATTACHMENT" ||
    asset.status !== "UPLOADED"
  )
    return;
  if (!asset.ownerUserId || !asset.ownerUser)
    throw new Error("Support attachment owner is missing");
  const actor: M01Actor = {
    id: asset.ownerUserId,
    role: asset.ownerUser.role,
    requestId: `media-support-${asset.id}`,
  };
  // Nhận việc nguyên tử: job lặp hoặc hai worker không xử lý cùng một ảnh.
  const claimed = await actorTransaction(actor, (tx) =>
    tx.mediaAsset.updateMany({
      where: { id: asset.id, status: "UPLOADED" },
      data: { status: "SCANNING" },
    }),
  );
  if (claimed.count === 0) return;
  try {
    const object = await mediaStorage.send(
      new GetObjectCommand({ Bucket: mediaBucket, Key: asset.objectKey }),
    );
    const bytes = Buffer.from(await object.Body!.transformToByteArray());
    if (bytes.length > M01_LIMITS.supportImageBytes)
      throw new Error("INVALID_SIZE");
    const scanResult = await scanIfEnabled(bytes);
    const checksumSha256 = createHash("sha256").update(bytes).digest("hex");
    const image = sharp(bytes, { failOn: "warning" }).rotate();
    const metadata = await image.metadata();
    if (!metadata.format || !["jpeg", "png", "webp"].includes(metadata.format))
      throw new Error("INVALID_IMAGE_SIGNATURE");
    const expectedFormat = ["jpg", "jpeg"].includes(asset.extension)
      ? "jpeg"
      : asset.extension;
    if (metadata.format !== expectedFormat)
      throw new Error("MIME_SIGNATURE_MISMATCH");
    const output = await image
      .resize(1600, 1600, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 86 })
      .toBuffer();
    const derivedMetadata = await sharp(output).metadata();
    const derivedObjectKey = `ready/support/${asset.ownerUserId}/${asset.id}.webp`;
    await mediaStorage.send(
      new PutObjectCommand({
        Bucket: mediaBucket,
        Key: derivedObjectKey,
        Body: output,
        ContentType: "image/webp",
        CacheControl: "private, no-store",
      }),
    );
    await actorTransaction(actor, (tx) =>
      tx.mediaAsset.update({
        where: { id: asset.id },
        data: {
          status: "READY",
          derivedObjectKey,
          detectedMime: "image/webp",
          bytes: BigInt(output.length),
          width: derivedMetadata.width,
          height: derivedMetadata.height,
          scanResult,
          checksumSha256,
          readyAt: new Date(),
        },
      }),
    );
  } catch (error) {
    await actorTransaction(actor, (tx) =>
      tx.mediaAsset.update({
        where: { id: asset.id },
        data: {
          status:
            error instanceof ScanUnavailableError ? "UPLOADED" : "REJECTED",
          rejectionCode:
            error instanceof ScanUnavailableError
              ? "SCAN_UNAVAILABLE"
              : error instanceof Error
                ? error.message.slice(0, 100)
                : "SCAN_FAILED",
        },
      }),
    );
    throw error;
  }
}

/** Điều kiện ảnh được dọn: tải dở > 24 giờ, ảnh thay thế > 7 ngày, ảnh hỗ trợ không gắn > 7 ngày. */
function orphanWhere(now: Date): Prisma.MediaAssetWhereInput {
  const pendingCutoff = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const orphanCutoff = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  return {
    OR: [
      { status: "PENDING", updatedAt: { lt: pendingCutoff } },
      { status: "ORPHANED", updatedAt: { lt: orphanCutoff } },
      {
        purpose: "SUPPORT_ATTACHMENT",
        status: "READY",
        updatedAt: { lt: orphanCutoff },
        supportLinks: { none: {} },
      },
    ],
  };
}

/**
 * Dọn ảnh không còn dùng. Chạy trong ngữ cảnh SYSTEM (RLS chỉ cho đọc và đánh
 * dấu DELETED). Đánh dấu trước với đúng điều kiện để không đụng ảnh vừa được
 * dùng lại, rồi mới xóa object trong kho.
 */
export async function cleanupOrphanMedia(now = new Date()) {
  const requestId = `media-cleanup-${now.toISOString()}`;
  const candidates = await systemTransaction(requestId, (tx) =>
    tx.mediaAsset.findMany({
      where: orphanWhere(now),
      select: { id: true, objectKey: true, derivedObjectKey: true },
      orderBy: { updatedAt: "asc" },
      take: 100,
    }),
  );
  let deleted = 0;
  // Object không xóa được (kho lỗi tạm thời) được trả về để worker ghi log.
  const failedKeys: string[] = [];
  for (const asset of candidates) {
    const marked = await systemTransaction(requestId, (tx) =>
      tx.mediaAsset.updateMany({
        where: { AND: [{ id: asset.id }, orphanWhere(now)] },
        data: { status: "DELETED" },
      }),
    );
    if (marked.count === 0) continue;
    deleted += 1;
    for (const key of [asset.objectKey, asset.derivedObjectKey])
      if (key)
        await mediaStorage
          .send(new DeleteObjectCommand({ Bucket: mediaBucket, Key: key }))
          .catch(() => failedKeys.push(key));
  }
  return { deleted, failedKeys };
}
