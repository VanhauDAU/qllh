import { connect } from "node:net";
import { createHash, randomUUID } from "node:crypto";
import {
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";
import sharp from "sharp";
import { actorTransaction } from "@qllh/database";
import { avatarUploadSchema, M02_LIMITS, DomainError } from "@qllh/domain";
import {
  isVirusScanEnabled,
  SCAN_SKIPPED,
  type MediaJobOwner,
} from "../../m01/media";
import { writeAudit, writeOutbox } from "../../m01/shared";
import { createStorageClient, signStorageUrl } from "../../storage-presign";
import {
  M02_EVENTS,
  dbNow,
  m02Error,
  teacherTransaction,
  type M02Actor,
} from "../shared";

const storage = createStorageClient(
  process.env.S3_ENDPOINT ?? "http://localhost:9000",
);
const bucket = process.env.S3_BUCKET ?? "qllh-private";
const purpose = "CLASS_IMAGE" as const;

class ScanUnavailableError extends Error {}

function classIdFromKey(key: string, workspaceId: string, assetId: string) {
  const prefix = `quarantine/class/${workspaceId}/`;
  if (!key.startsWith(prefix)) return null;
  const rest = key.slice(prefix.length);
  const slash = rest.indexOf("/");
  if (slash < 1 || !rest.slice(slash + 1).startsWith(`${assetId}.`))
    return null;
  return rest.slice(0, slash);
}

async function reserveQuota(
  tx: Parameters<Parameters<typeof teacherTransaction>[2]>[0]["tx"],
  workspaceId: string,
  bytes: bigint,
) {
  const count = await tx.$executeRaw`
    UPDATE "WorkspaceUsage" u
    SET "reservedBytes" = u."reservedBytes" + ${bytes}, "updatedAt" = clock_timestamp()
    FROM "WorkspaceLimit" l
    WHERE u."workspaceId" = ${workspaceId} AND l."workspaceId" = u."workspaceId"
      AND u."readyBytes" + u."reservedBytes" + ${bytes} <= l."storageBytes"`;
  if (!count)
    throw new DomainError("INVALID_SIZE", undefined, 413, { quota: true });
}

async function releaseReservation(
  tx: Parameters<Parameters<typeof teacherTransaction>[2]>[0]["tx"],
  workspaceId: string,
  assetId: string,
) {
  const [row] = await tx.$queryRaw<Array<{ bytes: bigint }>>`
    UPDATE "UploadReservation" SET status = 'RELEASED', "releasedAt" = clock_timestamp(), "updatedAt" = clock_timestamp()
    WHERE "workspaceId" = ${workspaceId} AND "assetId" = ${assetId} AND status = 'RESERVED'
    RETURNING bytes`;
  if (row)
    await tx.workspaceUsage.update({
      where: { workspaceId },
      data: { reservedBytes: { decrement: row.bytes } },
    });
  return row?.bytes ?? 0n;
}

export async function createClassImageUpload(
  actor: M02Actor,
  classId: string,
  rawInput: unknown,
) {
  const parsed = avatarUploadSchema.safeParse(rawInput);
  if (!parsed.success) {
    if (
      parsed.error.issues.some(
        (issue) =>
          issue.path[0] === "bytes" &&
          (issue.code === "too_big" || issue.code === "too_small"),
      )
    )
      throw new DomainError("INVALID_SIZE", undefined, 413);
    throw parsed.error;
  }
  const input = parsed.data;
  if (input.bytes > M02_LIMITS.classImageBytes)
    throw new DomainError("INVALID_SIZE", undefined, 413);
  const id = randomUUID();
  const asset = await teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      const classroom = await tx.classroom.findFirst({
        where: { workspaceId, id: classId },
        select: { id: true },
      });
      if (!classroom) throw m02Error("CLASS_NOT_FOUND", undefined, 404);
      const key = `quarantine/class/${workspaceId}/${classId}/${id}.${input.extension}`;
      await reserveQuota(tx, workspaceId, BigInt(input.bytes));
      const asset = await tx.mediaAsset.create({
        data: {
          id,
          ownerUserId: actor.id,
          workspaceId,
          purpose,
          objectKey: key,
          originalName: input.originalName,
          extension: input.extension,
          declaredMime: input.declaredMime,
          bytes: BigInt(input.bytes),
          expectedBytes: BigInt(input.bytes),
        },
      });
      const now = await dbNow(tx);
      await tx.uploadReservation.create({
        data: {
          workspaceId,
          assetId: id,
          bytes: BigInt(input.bytes),
          expiresAt: new Date(now.getTime() + 24 * 3_600_000),
        },
      });
      return asset;
    },
  );
  const uploadUrl = await signStorageUrl(
    new PutObjectCommand({
      Bucket: bucket,
      Key: asset.objectKey,
      ContentType: input.declaredMime,
      ContentLength: input.bytes,
      Metadata: { purpose: "class-image", owner: actor.id },
    }),
    300,
  );
  return { id, uploadUrl, expiresInSeconds: 300 };
}

export async function completeClassImageUpload(
  actor: M02Actor,
  classId: string,
  assetId: string,
) {
  const asset = await teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const row = await tx.mediaAsset.findFirst({
        where: {
          id: assetId,
          ownerUserId: actor.id,
          workspaceId,
          purpose,
          status: "PENDING",
        },
      });
      if (
        !row ||
        classIdFromKey(row.objectKey, workspaceId, assetId) !== classId
      )
        throw new DomainError("MEDIA_ASSET_NOT_FOUND", undefined, 404);
      return row;
    },
  );
  const head = await storage.send(
    new HeadObjectCommand({ Bucket: bucket, Key: asset.objectKey }),
  );
  const length = Number(head.ContentLength ?? 0);
  const mime = head.ContentType?.split(";")[0]?.toLowerCase();
  if (
    length !== Number(asset.bytes) ||
    length <= 0 ||
    length > M02_LIMITS.classImageBytes ||
    mime !== asset.declaredMime
  ) {
    await teacherTransaction(
      actor,
      { write: false },
      async ({ tx, workspaceId }) => {
        const changed = await tx.mediaAsset.updateMany({
          where: { id: assetId, status: "PENDING" },
          data: {
            status: "REJECTED",
            rejectionCode:
              length > M02_LIMITS.classImageBytes
                ? "INVALID_SIZE"
                : "MIME_EXTENSION_MISMATCH",
          },
        });
        if (changed.count) await releaseReservation(tx, workspaceId, assetId);
      },
    );
    await storage
      .send(new DeleteObjectCommand({ Bucket: bucket, Key: asset.objectKey }))
      .catch(() => undefined);
    throw new DomainError(
      length > M02_LIMITS.classImageBytes
        ? "INVALID_SIZE"
        : "MIME_EXTENSION_MISMATCH",
      undefined,
      400,
    );
  }
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const now = await dbNow(tx);
      const reservation = await tx.uploadReservation.findFirst({
        where: {
          assetId,
          workspaceId,
          status: "RESERVED",
          expiresAt: { gt: now },
        },
      });
      if (!reservation)
        throw new DomainError("MEDIA_ASSET_NOT_FOUND", undefined, 404);
      const changed = await tx.mediaAsset.updateMany({
        where: { id: assetId, status: "PENDING" },
        data: { status: "UPLOADED" },
      });
      if (!changed.count)
        throw new DomainError("MEDIA_ASSET_NOT_FOUND", undefined, 404);
      const event = M02_EVENTS.classImageUploaded;
      await writeAudit(tx, {
        actorId: actor.id,
        action: event,
        targetType: "MediaAsset",
        targetId: assetId,
        workspaceId,
        after: { classId, status: "UPLOADED" },
        requestId: actor.requestId,
      });
      await writeOutbox(tx, {
        type: event,
        dedupeKey: `${event}:${assetId}:1`,
        payload: {
          assetId,
          ownerUserId: actor.id,
          ownerRole: "TEACHER",
          workspaceId,
          classId,
        },
      });
      return { id: assetId, status: "UPLOADED" as const };
    },
  );
}

export async function getClassImageUpload(
  actor: M02Actor,
  classId: string,
  assetId: string,
) {
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const asset = await tx.mediaAsset.findFirst({
        where: { id: assetId, ownerUserId: actor.id, workspaceId, purpose },
        select: {
          id: true,
          objectKey: true,
          status: true,
          rejectionCode: true,
        },
      });
      if (
        !asset ||
        classIdFromKey(asset.objectKey, workspaceId, assetId) !== classId
      )
        throw new DomainError("MEDIA_ASSET_NOT_FOUND", undefined, 404);
      return {
        id: asset.id,
        status: asset.status,
        rejectionCode: asset.rejectionCode,
      };
    },
  );
}

async function scan(bytes: Buffer) {
  if (!(await isVirusScanEnabled())) return SCAN_SKIPPED;
  const host = process.env.CLAMAV_HOST;
  if (!host) throw new ScanUnavailableError("SCAN_UNAVAILABLE");
  const port = Number(process.env.CLAMAV_PORT ?? 3310);
  await new Promise<void>((resolve, reject) => {
    const socket = connect({ host, port });
    const chunks: Buffer[] = [];
    socket.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
    socket.once("error", () =>
      reject(new ScanUnavailableError("SCAN_UNAVAILABLE")),
    );
    socket.once("close", () => {
      const response = Buffer.concat(chunks).toString("utf8");
      if (response.includes("OK")) resolve();
      else if (response.includes("FOUND"))
        reject(new Error("MALWARE_DETECTED"));
      else reject(new ScanUnavailableError("SCAN_UNAVAILABLE"));
    });
    socket.once("connect", () => {
      socket.write("zINSTREAM\0");
      const size = Buffer.alloc(4);
      size.writeUInt32BE(bytes.length);
      socket.write(size);
      socket.write(bytes);
      socket.write(Buffer.alloc(4));
      socket.end();
    });
  });
  return "CLEAN";
}

/** Worker M02 gọi hàm này sau m02.class.image_uploaded; không nhận URL hay byte từ outbox. */
export async function processClassImageAsset(
  assetId: string,
  owner: MediaJobOwner,
) {
  if (owner.ownerRole !== "TEACHER") return;
  const actor: M02Actor = {
    id: owner.ownerUserId,
    role: "TEACHER",
    requestId: `media-class-${assetId}`,
  };
  const asset = await actorTransaction(actor, (tx) =>
    tx.mediaAsset.findFirst({
      where: {
        id: assetId,
        ownerUserId: owner.ownerUserId,
        purpose,
        status: "UPLOADED",
      },
    }),
  );
  if (!asset?.workspaceId) return;
  const classId = classIdFromKey(asset.objectKey, asset.workspaceId, asset.id);
  if (!classId) return;
  const claimed = await actorTransaction(actor, (tx) =>
    tx.mediaAsset.updateMany({
      where: {
        id: assetId,
        ownerUserId: owner.ownerUserId,
        status: "UPLOADED",
      },
      data: { status: "SCANNING" },
    }),
  );
  if (!claimed.count) return;
  let committed = false;
  let derivedKey: string | null = null;
  try {
    const object = await storage.send(
      new GetObjectCommand({ Bucket: bucket, Key: asset.objectKey }),
    );
    const bytes = Buffer.from(await object.Body!.transformToByteArray());
    if (
      !bytes.length ||
      bytes.length > M02_LIMITS.classImageBytes ||
      bytes.length !== Number(asset.bytes)
    )
      throw new Error("INVALID_SIZE");
    const scanResult = await scan(bytes);
    const image = sharp(bytes, { failOn: "warning" }).rotate();
    const metadata = await image.metadata();
    const expectedFormat = ["jpg", "jpeg"].includes(asset.extension)
      ? "jpeg"
      : asset.extension;
    if (!metadata.format || !["jpeg", "png", "webp"].includes(metadata.format))
      throw new Error("INVALID_IMAGE_SIGNATURE");
    if (
      metadata.format !== expectedFormat ||
      asset.declaredMime !==
        (expectedFormat === "jpeg" ? "image/jpeg" : `image/${expectedFormat}`)
    )
      throw new Error("MIME_SIGNATURE_MISMATCH");
    const output = await image
      .resize(1600, 1600, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 86 })
      .toBuffer();
    if (!output.length || output.length > M02_LIMITS.classImageBytes)
      throw new Error("INVALID_SIZE");
    const derived = await sharp(output).metadata();
    const key = `ready/class/${asset.workspaceId}/${classId}/${asset.id}.webp`;
    derivedKey = key;
    await storage.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: output,
        ContentType: "image/webp",
        CacheControl: "private, no-store",
      }),
    );
    await teacherTransaction(
      actor,
      { write: false },
      async ({ tx, workspaceId }) => {
        if (workspaceId !== asset.workspaceId)
          throw m02Error("CLASS_NOT_FOUND", undefined, 404);
        const classroom = await tx.classroom.findFirst({
          where: { workspaceId, id: classId },
        });
        if (!classroom) throw m02Error("CLASS_NOT_FOUND", undefined, 404);
        const old =
          classroom.imageAssetId && classroom.imageAssetId !== assetId
            ? await tx.mediaAsset.findFirst({
                where: { id: classroom.imageAssetId, workspaceId, purpose },
              })
            : null;
        await tx.mediaAsset.update({
          where: { id: assetId },
          data: {
            status: "READY",
            derivedObjectKey: key,
            detectedMime: "image/webp",
            bytes: BigInt(output.length),
            width: derived.width,
            height: derived.height,
            scanResult,
            checksumSha256: createHash("sha256").update(bytes).digest("hex"),
            readyAt: new Date(),
          },
        });
        // Không tăng `version`: ảnh được gắn bất đồng bộ (worker quét xong),
        // không phải trường giáo viên sửa theo expectedVersion. Tăng version ở
        // đây làm thao tác ngay sau đó (lưu cài đặt, kết thúc/lưu trữ lớp)
        // bị STALE_VERSION giả dù giáo viên đã thấy dữ liệu mới nhất.
        const updated = await tx.classroom.update({
          where: { id: classId },
          data: { imageAssetId: assetId },
        });
        const released = await tx.$queryRaw<Array<{ bytes: bigint }>>`
          UPDATE "UploadReservation" SET status = 'SETTLED', "settledAt" = clock_timestamp(), "updatedAt" = clock_timestamp()
          WHERE "workspaceId" = ${workspaceId} AND "assetId" = ${assetId} AND status = 'RESERVED'
          RETURNING bytes`;
        if (!released[0]) throw new Error("CLASS_IMAGE_RESERVATION_MISSING");
        await tx.workspaceUsage.update({
          where: { workspaceId },
          data: { reservedBytes: { decrement: released[0].bytes } },
        });
        await tx.workspaceUsage.update({
          where: { workspaceId },
          data: {
            readyBytes: { increment: output.length },
            mediaBytes: { increment: output.length },
          },
        });
        if (old) {
          const references = await tx.classroom.count({
            where: { workspaceId, imageAssetId: old.id },
          });
          if (!references && old.status === "READY") {
            await tx.mediaAsset.update({
              where: { id: old.id },
              data: { status: "ORPHANED" },
            });
            await tx.workspaceUsage.update({
              where: { workspaceId },
              data: {
                readyBytes: { decrement: old.bytes ?? 0n },
                mediaBytes: { decrement: old.bytes ?? 0n },
              },
            });
          }
        }
        await writeAudit(tx, {
          actorId: actor.id,
          action: M02_EVENTS.classUpdated,
          targetType: "Classroom",
          targetId: classId,
          workspaceId,
          after: { imageAssetId: assetId, version: updated.version },
          requestId: actor.requestId,
        });
        await writeOutbox(tx, {
          type: M02_EVENTS.classUpdated,
          // Version không đổi nên khóa theo ảnh, tránh trùng sự kiện cập nhật
          // khác cùng version.
          dedupeKey: `${M02_EVENTS.classUpdated}:${classId}:image:${assetId}`,
          payload: { workspaceId, classId, version: updated.version },
        });
      },
    );
    committed = true;
    await storage
      .send(new DeleteObjectCommand({ Bucket: bucket, Key: asset.objectKey }))
      .catch(() => undefined);
  } catch (error) {
    if (committed) return;
    const retry = error instanceof ScanUnavailableError;
    await teacherTransaction(
      actor,
      { write: false },
      async ({ tx, workspaceId }) => {
        const changed = await tx.mediaAsset.updateMany({
          where: { id: assetId, status: "SCANNING" },
          data: {
            status: retry ? "UPLOADED" : "REJECTED",
            rejectionCode: retry
              ? "SCAN_UNAVAILABLE"
              : error instanceof Error
                ? error.message.slice(0, 100)
                : "SCAN_FAILED",
          },
        });
        if (changed.count && !retry)
          await releaseReservation(tx, workspaceId, assetId);
      },
    );
    if (!retry) {
      await storage
        .send(new DeleteObjectCommand({ Bucket: bucket, Key: asset.objectKey }))
        .catch(() => undefined);
      if (derivedKey)
        await storage
          .send(new DeleteObjectCommand({ Bucket: bucket, Key: derivedKey }))
          .catch(() => undefined);
    }
    throw error;
  }
}
