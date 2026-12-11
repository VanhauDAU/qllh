import { randomUUID } from "node:crypto";
import { crc32, deflateSync } from "node:zlib";
import { DeleteObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@qllh/database";
import {
  completeClassImageUpload,
  createClass,
  createClassImageUpload,
  createCourse,
  getClassImageUpload,
  isVirusScanEnabled,
  m02ClassImageJob,
  processClassImageAsset,
  runStorageSweep,
  provisionTeacher,
  runM02ClassImageJob,
} from "@qllh/services";
import {
  cleanupFixtures,
  fixtureAdmin,
  fixtureIds,
  owner,
  quiesce,
} from "../support/m01-fixtures";

const suffix = randomUUID().slice(0, 8);
const ids = fixtureIds(suffix);
const storage = new S3Client({
  endpoint: process.env.S3_ENDPOINT ?? "http://localhost:9000",
  region: process.env.S3_REGION ?? "us-east-1",
  forcePathStyle: true,
  credentials: {
    accessKeyId: process.env.S3_ACCESS_KEY ?? "",
    secretAccessKey: process.env.S3_SECRET_KEY ?? "",
  },
});
const bucket = process.env.S3_BUCKET ?? "qllh-private";
let teacher: { userId: string; workspaceId: string };
let classId: string;
let firstImageId: string;
const actor = () => ({
  id: teacher.userId,
  role: "TEACHER" as const,
  requestId: ids.requestId,
});
const keys: string[] = [];
function png(size: number) {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 2, 0, 0, 0], 8);
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(size * 3, 100)]);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(Buffer.concat(Array(size).fill(row)))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

beforeAll(async () => {
  const adminId = await fixtureAdmin(suffix);
  teacher = await provisionTeacher(
    { id: adminId, role: "ADMIN", requestId: ids.requestId },
    {
      name: `Giáo viên ${suffix}`,
      email: ids.email("image"),
      phoneE164: `+849${String(Date.now()).slice(-8)}`,
      workspaceName: `Lớp ảnh ${suffix}`,
      workspaceSlug: `it-image-${suffix}`,
    },
  );
  const course = await createCourse(actor(), { name: `Khóa ảnh ${suffix}` });
  classId = (
    await createClass(actor(), {
      courseId: course.id,
      name: `Lớp ảnh ${suffix}`,
      capacity: 5,
      mode: "ONLINE",
      baseFee: "0",
      timezone: "Asia/Ho_Chi_Minh",
    })
  ).id;
});
afterAll(async () => {
  await owner.classroom.updateMany({
    where: { id: classId },
    data: { imageAssetId: null },
  });
  for (const key of keys)
    await storage
      .send(new DeleteObjectCommand({ Bucket: bucket, Key: key }))
      .catch(() => undefined);
  await cleanupFixtures(suffix);
  await owner.$disconnect();
  await db.$disconnect();
});

describe("M02 classrooms image", () => {
  it("B4: dự trữ ảnh lớp hết hạn, dọn song song hoàn tất và giải phóng đúng một lần", async () => {
    const before = await owner.workspaceUsage.findUniqueOrThrow({
      where: { workspaceId: teacher.workspaceId },
    });
    const reserved = await createClassImageUpload(actor(), classId, {
      originalName: "expired.png",
      extension: "png",
      declaredMime: "image/png",
      bytes: 2,
    });
    const asset = await owner.mediaAsset.findUniqueOrThrow({
      where: { id: reserved.id },
    });
    keys.push(asset.objectKey);
    const put = await fetch(reserved.uploadUrl, {
      method: "PUT",
      headers: { "content-type": "image/png" },
      body: new Uint8Array([1, 2]),
    });
    expect(put.ok).toBe(true);
    await owner.uploadReservation.update({
      where: { assetId: reserved.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await Promise.allSettled([
      completeClassImageUpload(actor(), classId, reserved.id),
      runStorageSweep(ids.requestId),
    ]);
    await runStorageSweep(ids.requestId);
    expect(
      (
        await owner.uploadReservation.findUniqueOrThrow({
          where: { assetId: reserved.id },
        })
      ).status,
    ).toBe("RELEASED");
    expect(
      (
        await owner.mediaAsset.findUniqueOrThrow({
          where: { id: reserved.id },
        })
      ).status,
    ).toBe("DELETED");
    expect(
      (
        await owner.workspaceUsage.findUniqueOrThrow({
          where: { workspaceId: teacher.workspaceId },
        })
      ).reservedBytes,
    ).toBe(before.reservedBytes);
  });

  it("enforces the decimal 5 MB limit", async () => {
    await expect(
      createClassImageUpload(actor(), classId, {
        originalName: "large.png",
        extension: "png",
        declaredMime: "image/png",
        bytes: 5_000_001,
      }),
    ).rejects.toMatchObject({ code: "INVALID_SIZE" });
  });

  it("scans, converts, accounts for and attaches a READY class image", async () => {
    const bytes = png(24);
    const reserved = await createClassImageUpload(actor(), classId, {
      originalName: "class.png",
      extension: "png",
      declaredMime: "image/png",
      bytes: bytes.length,
    });
    firstImageId = reserved.id;
    const upload = await fetch(reserved.uploadUrl, {
      method: "PUT",
      headers: { "content-type": "image/png" },
      body: new Uint8Array(bytes),
    });
    expect(upload.ok).toBe(true);
    const pending = await owner.mediaAsset.findUniqueOrThrow({
      where: { id: reserved.id },
    });
    keys.push(pending.objectKey);
    await completeClassImageUpload(actor(), classId, reserved.id);
    await quiesce(suffix);
    const event = await owner.outboxEvent.findFirstOrThrow({
      where: {
        type: "m02.class.image_uploaded",
        dedupeKey: `m02.class.image_uploaded:${reserved.id}:1`,
      },
    });
    expect(event.payload).toMatchObject({
      assetId: reserved.id,
      ownerUserId: teacher.userId,
      ownerRole: "TEACHER",
      workspaceId: teacher.workspaceId,
      classId,
    });
    const versionBefore = (
      await owner.classroom.findUniqueOrThrow({ where: { id: classId } })
    ).version;
    await processClassImageAsset(reserved.id, {
      ownerUserId: teacher.userId,
      ownerRole: "TEACHER",
    });
    await processClassImageAsset(reserved.id, {
      ownerUserId: teacher.userId,
      ownerRole: "TEACHER",
    });
    // Gắn ảnh bất đồng bộ không làm thao tác đang mở của giáo viên bị
    // STALE_VERSION (audit BUG-03).
    expect(
      (await owner.classroom.findUniqueOrThrow({ where: { id: classId } }))
        .version,
    ).toBe(versionBefore);
    const asset = await owner.mediaAsset.findUniqueOrThrow({
      where: { id: reserved.id },
    });
    if (asset.derivedObjectKey) keys.push(asset.derivedObjectKey);
    expect(asset.status).toBe("READY");
    expect(asset.detectedMime).toBe("image/webp");
    expect(asset.scanResult).toBe(
      (await isVirusScanEnabled()) ? "CLEAN" : "SKIPPED_SCAN_DISABLED",
    );
    expect(
      (await owner.classroom.findUniqueOrThrow({ where: { id: classId } }))
        .imageAssetId,
    ).toBe(reserved.id);
    expect(
      (await getClassImageUpload(actor(), classId, reserved.id)).status,
    ).toBe("READY");
    const usage = await owner.workspaceUsage.findUniqueOrThrow({
      where: { workspaceId: teacher.workspaceId },
    });
    expect(usage.reservedBytes).toBe(0n);
    expect(usage.readyBytes).toBe(asset.bytes);
  });

  // Đi qua đúng đường worker: outbox m02.class.image_uploaded → job của queue
  // m02-class-image. READY/REJECTED qua job có ở m02-admissions-acceptance.
  it("replaces the class image through the m02-class-image job and updates logical quota", async () => {
    const bytes = png(30);
    const reserved = await createClassImageUpload(actor(), classId, {
      originalName: "replacement.png",
      extension: "png",
      declaredMime: "image/png",
      bytes: bytes.length,
    });
    const put = await fetch(reserved.uploadUrl, {
      method: "PUT",
      headers: { "content-type": "image/png" },
      body: new Uint8Array(bytes),
    });
    expect(put.ok).toBe(true);
    const pending = await owner.mediaAsset.findUniqueOrThrow({
      where: { id: reserved.id },
    });
    keys.push(pending.objectKey);
    await completeClassImageUpload(actor(), classId, reserved.id);
    await quiesce(suffix);
    const event = await owner.outboxEvent.findFirstOrThrow({
      where: {
        type: "m02.class.image_uploaded",
        dedupeKey: `m02.class.image_uploaded:${reserved.id}:1`,
      },
    });
    const job = m02ClassImageJob(event);
    expect(job).toMatchObject({ assetId: reserved.id, classId });
    expect(await runM02ClassImageJob(job)).toBe(true);
    const asset = await owner.mediaAsset.findUniqueOrThrow({
      where: { id: reserved.id },
    });
    if (asset.derivedObjectKey) keys.push(asset.derivedObjectKey);
    expect(asset.status).toBe("READY");
    expect(
      (
        await owner.mediaAsset.findUniqueOrThrow({
          where: { id: firstImageId },
        })
      ).status,
    ).toBe("ORPHANED");
    expect(
      (await owner.classroom.findUniqueOrThrow({ where: { id: classId } }))
        .imageAssetId,
    ).toBe(reserved.id);
    const usage = await owner.workspaceUsage.findUniqueOrThrow({
      where: { workspaceId: teacher.workspaceId },
    });
    expect(usage.readyBytes).toBe(asset.bytes);
    expect(usage.reservedBytes).toBe(0n);
  });

  it("rejects bytes that do not match an allowed image signature", async () => {
    const bytes = Buffer.from("not a PNG");
    const reserved = await createClassImageUpload(actor(), classId, {
      originalName: "fake.png",
      extension: "png",
      declaredMime: "image/png",
      bytes: bytes.length,
    });
    const put = await fetch(reserved.uploadUrl, {
      method: "PUT",
      headers: { "content-type": "image/png" },
      body: new Uint8Array(bytes),
    });
    expect(put.ok).toBe(true);
    await completeClassImageUpload(actor(), classId, reserved.id);
    await quiesce(suffix);
    await expect(
      processClassImageAsset(reserved.id, {
        ownerUserId: teacher.userId,
        ownerRole: "TEACHER",
      }),
    ).rejects.toBeTruthy();
    expect(
      (await owner.mediaAsset.findUniqueOrThrow({ where: { id: reserved.id } }))
        .status,
    ).toBe("REJECTED");
    expect(
      (
        await owner.workspaceUsage.findUniqueOrThrow({
          where: { workspaceId: teacher.workspaceId },
        })
      ).reservedBytes,
    ).toBe(0n);
  });

  it("checks the workspace quota atomically at the backend", async () => {
    const usage = await owner.workspaceUsage.findUniqueOrThrow({
      where: { workspaceId: teacher.workspaceId },
    });
    async function reservePut(name: string) {
      const reserved = await createClassImageUpload(actor(), classId, {
        originalName: name,
        extension: "png",
        declaredMime: "image/png",
        bytes: 2,
      });
      const asset = await owner.mediaAsset.findUniqueOrThrow({
        where: { id: reserved.id },
      });
      keys.push(asset.objectKey);
      const put = await fetch(reserved.uploadUrl, {
        method: "PUT",
        headers: { "content-type": "image/png" },
        body: new Uint8Array([1, 2]),
      });
      expect(put.ok).toBe(true);
      return reserved.id;
    }
    await owner.workspaceLimit.update({
      where: { workspaceId: teacher.workspaceId },
      data: {
        storageBytes: usage.readyBytes + usage.reservedBytes + 1n,
        version: { increment: 1 },
      },
    });
    await expect(reservePut("quota.png")).rejects.toMatchObject({
      code: "INVALID_SIZE",
    });
    await owner.workspaceLimit.update({
      where: { workspaceId: teacher.workspaceId },
      data: {
        storageBytes: usage.readyBytes + usage.reservedBytes + 2n,
        version: { increment: 1 },
      },
    });
    const attempts = await Promise.allSettled([
      reservePut("race-0.png"),
      reservePut("race-1.png"),
    ]);
    expect(
      attempts.filter((attempt) => attempt.status === "fulfilled"),
    ).toHaveLength(1);
    const winner = attempts.find((attempt) => attempt.status === "fulfilled");
    if (winner?.status === "fulfilled")
      await completeClassImageUpload(actor(), classId, winner.value);
    await quiesce(suffix);
  });
});
