import { randomUUID } from "node:crypto";
import { crc32, deflateSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { HeadObjectCommand, DeleteObjectCommand } from "@aws-sdk/client-s3";
import { createDatabaseClient, db } from "@qllh/database";
import {
  activateProvisionedTeacher,
  bucket,
  completeAvatarUpload,
  createAvatarUpload,
  emailTokenFromOutbox,
  ensureBucket,
  getScannerStatus,
  isVirusScanEnabled,
  executeRoleChangeByToken,
  processAvatarAsset,
  provisionTeacher,
  requestRoleChange,
  resendEmailDelivery,
  storage,
} from "@qllh/services";

/*
 * Nghiệm thu M01 trên hạ tầng local thật (Postgres có RLS, RustFS, ClamAV).
 * Dữ liệu do test tự tạo (mọi email/id chứa `suffix`) và được dọn sau khi chạy.
 * Sự kiện outbox của test được đánh dấu đã phát ngay để worker đang chạy không
 * gửi email hay xử lý ảnh thay cho test.
 */
const url = new URL(process.env.DATABASE_URL!);
url.username = "qllh";
url.password = process.env.DB_PASSWORD!;
const owner = createDatabaseClient(url.toString());

const suffix = randomUUID().slice(0, 8);
const requestId = `it-acc-${suffix}`;
const email = (name: string) => `it-${name}-${suffix}@example.invalid`;
let phoneSeq = 0;
const phone = () =>
  `+849${String(Date.now()).slice(-6)}${String(phoneSeq++).padStart(2, "0")}`;
let adminId = "";
const admin = () => ({ id: adminId, role: "ADMIN" as const, requestId });
const objectKeys: string[] = [];

/** Lấy payload outbox mới nhất của test rồi đánh dấu đã phát. */
async function takeOutbox(type: string, match: string) {
  const [event] = await owner.$queryRaw<
    { id: string; payload: Record<string, unknown> }[]
  >`SELECT id, payload FROM "OutboxEvent"
    WHERE type = ${type} AND payload::text LIKE ${"%" + match + "%"}
    ORDER BY "occurredAt" DESC LIMIT 1`;
  await quiesce();
  return event;
}

async function quiesce() {
  await owner.$executeRaw`UPDATE "OutboxEvent" SET "publishedAt" = now()
    WHERE "publishedAt" IS NULL AND payload::text LIKE ${"%" + suffix + "%"}`;
}

/** PNG RGB tối thiểu, hợp lệ, không cần thư viện ảnh. */
function png(size: number, rgb: [number, number, number]) {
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
  const row = Buffer.concat([
    Buffer.from([0]),
    Buffer.alloc(size * 3).map((_, i) => rgb[i % 3]),
  ]);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(Buffer.concat(Array(size).fill(row)))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

beforeAll(async () => {
  const existing = await owner.user.findFirst({
    where: { role: "ADMIN", status: { not: "DELETED" } },
    select: { id: true },
  });
  if (existing) adminId = existing.id;
  else {
    adminId = `it-acc-admin-${suffix}`;
    await owner.user.create({
      data: {
        id: adminId,
        name: "IT Admin",
        email: email("admin"),
        role: "ADMIN",
        status: "ACTIVE",
        emailVerified: true,
        phoneE164: phone(),
      },
    });
  }
  await ensureBucket();
});

afterAll(async () => {
  await quiesce();
  for (const Key of objectKeys)
    await storage
      .send(new DeleteObjectCommand({ Bucket: bucket, Key }))
      .catch(() => undefined);
  const users = await owner.user.findMany({
    where: { email: { contains: suffix } },
    select: { id: true },
  });
  const userIds = users.map((user) => user.id);
  const events = await owner.$queryRaw<{ id: string }[]>`
    SELECT id FROM "OutboxEvent" WHERE payload::text LIKE ${"%" + suffix + "%"}`;
  const eventIds = events.map((event) => event.id);
  const workspaces = await owner.workspace.findMany({
    where: { ownerId: { in: userIds } },
    select: { id: true },
  });
  const workspaceIds = workspaces.map((workspace) => workspace.id);
  await owner.emailDelivery.deleteMany({
    where: { outboxEventId: { in: eventIds } },
  });
  await owner.outboxEvent.deleteMany({ where: { id: { in: eventIds } } });
  await owner.auditEvent.deleteMany({
    where: {
      OR: [
        { requestId: { startsWith: requestId } },
        { actorId: { in: userIds } },
        { targetId: { in: userIds } },
      ],
    },
  });
  await owner.userProfile.deleteMany({ where: { userId: { in: userIds } } });
  await owner.mediaAsset.deleteMany({
    where: { ownerUserId: { in: userIds } },
  });
  await owner.roleChangeRequest.deleteMany({
    where: { userId: { in: userIds } },
  });
  await owner.teacherProvisioning.deleteMany({
    where: { userId: { in: userIds } },
  });
  await owner.workspaceSlugHistory.deleteMany({
    where: { workspaceId: { in: workspaceIds } },
  });
  await owner.workspaceLimit.deleteMany({
    where: { workspaceId: { in: workspaceIds } },
  });
  await owner.workspaceUsage.deleteMany({
    where: { workspaceId: { in: workspaceIds } },
  });
  await owner.workspace.deleteMany({ where: { id: { in: workspaceIds } } });
  await owner.session.deleteMany({ where: { userId: { in: userIds } } });
  await owner.account.deleteMany({ where: { userId: { in: userIds } } });
  await owner.user.deleteMany({ where: { id: { in: userIds } } });
  await owner.$disconnect();
  await db.$disconnect();
});

describe("teacher provisioning (AT-001/002)", () => {
  it("accepts only one of two concurrent invitations for the same email", async () => {
    const input = (slug: string) => ({
      name: "Giáo viên Trùng",
      email: email("dup"),
      phoneE164: phone(),
      workspaceName: "Lớp trùng",
      workspaceSlug: `it-dup-${slug}-${suffix}`,
    });
    const results = await Promise.allSettled([
      provisionTeacher(admin(), input("a")),
      provisionTeacher(admin(), input("b")),
    ]);
    await quiesce();
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find((r) => r.status === "rejected");
    expect(rejected?.reason).toMatchObject({ code: "EMAIL_ALREADY_EXISTS" });
    expect(await owner.user.count({ where: { email: email("dup") } })).toBe(1);
  });

  it("activates with the emailed token exactly once", async () => {
    const created = await provisionTeacher(admin(), {
      name: "Giáo viên Kích hoạt",
      email: email("activate"),
      phoneE164: phone(),
      workspaceName: "Lớp kích hoạt",
      workspaceSlug: `it-activate-${suffix}`,
    });
    const event = await takeOutbox(
      "identity.teacher.activation.requested",
      email("activate"),
    );
    // F-01: outbox không giữ mã thô; DB chỉ có sha256(mã).
    expect(event.payload).not.toHaveProperty("token");
    const token = String(
      emailTokenFromOutbox(
        "identity.teacher.activation.requested",
        event.payload,
      ),
    );
    const activation = {
      token,
      passwordHash: "integration-test-hash",
      phoneE164: phone(),
      locale: "vi" as const,
      timezone: "Asia/Ho_Chi_Minh",
      requestId,
    };
    await expect(activateProvisionedTeacher(activation)).resolves.toEqual({
      userId: created.userId,
      workspaceId: created.workspaceId,
    });
    await quiesce();
    const user = await owner.user.findUnique({ where: { id: created.userId } });
    expect(user).toMatchObject({ status: "ACTIVE", emailVerified: true });
    await expect(activateProvisionedTeacher(activation)).rejects.toMatchObject({
      code: "TOKEN_INVALID_OR_EXPIRED",
    });
  });
});

describe("role change (AT-004/005)", () => {
  it("rolls back completely when the new workspace slug is taken, then succeeds", async () => {
    const studentId = `it-acc-student-${suffix}`;
    const slug = `it-role-${suffix}`;
    await owner.user.create({
      data: {
        id: studentId,
        name: "Học viên Đổi vai",
        email: email("student"),
        role: "STUDENT",
        status: "ACTIVE",
        emailVerified: true,
        phoneE164: phone(),
      },
    });
    await requestRoleChange(admin(), {
      userId: studentId,
      fromRole: "STUDENT",
      toRole: "TEACHER",
      reason: "Học viên trở thành giáo viên",
      workspaceName: "Lớp mới",
      workspaceSlug: slug,
    });
    const event = await takeOutbox(
      "identity.role-change.consent.requested",
      email("student"),
    );
    expect(event.payload).not.toHaveProperty("token");
    const token = String(
      emailTokenFromOutbox(
        "identity.role-change.consent.requested",
        event.payload,
      ),
    );

    // Một giáo viên khác chiếm slug trước khi học viên đồng ý.
    const blocker = await provisionTeacher(admin(), {
      name: "Giáo viên Chiếm slug",
      email: email("blocker"),
      phoneE164: phone(),
      workspaceName: "Lớp chiếm",
      workspaceSlug: slug,
    });
    await quiesce();
    await expect(
      executeRoleChangeByToken(token, `${requestId}-consent`),
    ).rejects.toMatchObject({ code: "SLUG_ALREADY_EXISTS" });
    expect(
      await owner.user.findUnique({
        where: { id: studentId },
        select: { role: true },
      }),
    ).toEqual({ role: "STUDENT" });
    expect(await owner.workspace.count({ where: { ownerId: studentId } })).toBe(
      0,
    );
    expect(
      await owner.roleChangeRequest.findFirst({
        where: { userId: studentId },
        select: { status: true },
      }),
    ).toEqual({ status: "AWAITING_USER_CONSENT" });

    // Giải phóng slug: lần đồng ý tiếp theo phải thành công trọn vẹn.
    await owner.workspace.update({
      where: { id: blocker.workspaceId },
      data: { slug: `it-freed-${suffix}` },
    });
    await expect(
      executeRoleChangeByToken(token, `${requestId}-consent`),
    ).resolves.toEqual({ userId: studentId, role: "TEACHER" });
    const workspace = await owner.workspace.findFirst({
      where: { ownerId: studentId },
      select: { slug: true },
    });
    expect(workspace).toEqual({ slug });
    await expect(
      executeRoleChangeByToken(token, `${requestId}-consent`),
    ).rejects.toMatchObject({ code: "TOKEN_INVALID_OR_EXPIRED" });
  });
});

describe("avatar pipeline on RustFS + ClamAV (AT-008)", () => {
  const userId = `it-acc-media-${suffix}`;
  const actor = { id: userId, role: "STUDENT" as const, requestId };
  const scanKey = "media.virus_scan_enabled";
  // CI không chạy ClamAV: khi đó tạm tắt quét trong lúc test rồi trả lại.
  let restoreScan: (() => Promise<unknown>) | null = null;

  afterAll(async () => {
    await restoreScan?.();
  });

  beforeAll(async () => {
    if ((await isVirusScanEnabled()) && (await getScannerStatus()) !== "ok") {
      const before = await owner.systemSettingOverride.findFirst({
        where: { key: scanKey, scope: "SYSTEM", scopeId: null },
      });
      if (before) {
        await owner.systemSettingOverride.update({
          where: { id: before.id },
          data: { value: false },
        });
        restoreScan = () =>
          owner.systemSettingOverride.update({
            where: { id: before.id },
            data: { value: before.value ?? true },
          });
      } else {
        const created = await owner.systemSettingOverride.create({
          data: {
            key: scanKey,
            value: false,
            reason: "Integration test without ClamAV",
            createdById: adminId,
          },
        });
        restoreScan = () =>
          owner.systemSettingOverride.delete({ where: { id: created.id } });
      }
    }
    await owner.user.create({
      data: {
        id: userId,
        name: "Học viên Ảnh",
        email: email("media"),
        role: "STUDENT",
        status: "ACTIVE",
        emailVerified: true,
        phoneE164: phone(),
      },
    });
  });

  async function upload(bytes: Buffer, name: string) {
    const reserved = await createAvatarUpload(actor, {
      originalName: name,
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
    await completeAvatarUpload(actor, reserved.id);
    await quiesce();
    const job = {
      assetId: reserved.id,
      ownerUserId: userId,
      ownerRole: actor.role,
    };
    await processAvatarAsset(reserved.id, job).catch(() => undefined);
    // Một lần xử lý lặp (job trùng) không được làm gì thêm.
    await processAvatarAsset(reserved.id, job);
    const asset = await owner.mediaAsset.findUniqueOrThrow({
      where: { id: reserved.id },
    });
    objectKeys.push(asset.objectKey);
    if (asset.derivedObjectKey) objectKeys.push(asset.derivedObjectKey);
    return asset;
  }

  it("scans a clean image, stores a WebP copy and sets it as avatar", async () => {
    const asset = await upload(png(32, [14, 124, 94]), "mint.png");
    // Admin có thể đang tắt quét virus: kết quả phải khớp công tắc hiện tại.
    const scanned = await isVirusScanEnabled();
    expect(asset).toMatchObject({
      status: "READY",
      scanResult: scanned ? "CLEAN" : "SKIPPED_SCAN_DISABLED",
      detectedMime: "image/webp",
    });
    await expect(
      storage.send(
        new HeadObjectCommand({ Bucket: bucket, Key: asset.derivedObjectKey! }),
      ),
    ).resolves.toBeTruthy();
    expect(
      await owner.userProfile.findUnique({
        where: { userId },
        select: { avatarAssetId: true },
      }),
    ).toEqual({ avatarAssetId: asset.id });
  });

  it("rejects bytes that are not really an image and keeps the old avatar", async () => {
    const before = await owner.userProfile.findUnique({ where: { userId } });
    const fake = Buffer.from("this is plain text pretending to be a png");
    const asset = await upload(fake, "fake.png");
    expect(asset.status).toBe("REJECTED");
    expect(asset.derivedObjectKey).toBeNull();
    const after = await owner.userProfile.findUnique({ where: { userId } });
    expect(after?.avatarAssetId).toBe(before?.avatarAssetId);
  });

  it("marks the previous avatar as orphaned when a new one is ready", async () => {
    const previous = await owner.userProfile.findUnique({ where: { userId } });
    const asset = await upload(png(24, [37, 99, 235]), "blue.png");
    expect(asset.status).toBe("READY");
    const old = await owner.mediaAsset.findUnique({
      where: { id: previous!.avatarAssetId! },
      select: { status: true },
    });
    expect(old).toEqual({ status: "ORPHANED" });
  });
});

describe("email resend (ADMIN-023)", () => {
  async function failedDelivery(templateKey: string) {
    const event = await owner.outboxEvent.create({
      data: {
        // Loại sự kiện không gửi mail: worker chỉ đánh dấu đã phát.
        type: "it.acceptance.noop",
        dedupeKey: `it-email-${templateKey}-${suffix}`,
        payload: { marker: suffix },
        publishedAt: new Date(),
      },
    });
    return owner.emailDelivery.create({
      data: {
        outboxEventId: event.id,
        templateKey,
        recipientHash: `it-${suffix}-${templateKey}`,
        recipientMask: "it***@example.invalid",
        status: "FAILED_RETRYABLE",
        attempts: 3,
        lastErrorCode: "SMTP_DELIVERY_FAILED",
      },
    });
  }

  it("requeues a failed email once and audits it", async () => {
    const delivery = await failedDelivery("identity.account.locked");
    await expect(resendEmailDelivery(admin(), delivery.id)).resolves.toEqual({
      id: delivery.id,
      status: "PENDING",
    });
    const audit = await owner.auditEvent.findFirst({
      where: { action: "email.delivery.resent", targetId: delivery.id },
    });
    expect(audit).not.toBeNull();
    await expect(
      resendEmailDelivery(admin(), delivery.id),
    ).rejects.toMatchObject({ code: "EMAIL_NOT_RESENDABLE" });
  });

  it("refuses emails with one-time links and non-admins", async () => {
    const delivery = await failedDelivery(
      "identity.teacher.activation.requested",
    );
    await expect(
      resendEmailDelivery(admin(), delivery.id),
    ).rejects.toMatchObject({ code: "EMAIL_RESEND_NEEDS_NEW_LINK" });
    await expect(
      resendEmailDelivery(
        { id: `it-acc-media-${suffix}`, role: "STUDENT", requestId },
        delivery.id,
      ),
    ).rejects.toThrow();
  });
});
