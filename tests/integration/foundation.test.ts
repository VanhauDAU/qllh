import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";
import {
  actorTransaction,
  db,
  createDatabaseClient,
  tenantTransaction,
} from "@qllh/database";
import {
  ensureBucket,
  storage,
  bucket,
  queue,
  logger,
  getTeacherWorkspace,
} from "@qllh/services";
import {
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";
const url = new URL(process.env.DATABASE_URL!);
url.username = "qllh";
url.password = process.env.DB_PASSWORD!;
const admin = createDatabaseClient(url.toString());
const suffix = randomUUID();
const one = `test-one-${suffix}`,
  two = `test-two-${suffix}`,
  ws1 = `ws-one-${suffix}`,
  ws2 = `ws-two-${suffix}`;
const provisioningId = `provisioning-${suffix}`;
beforeAll(async () => {
  await admin.user.createMany({
    data: [
      {
        id: one,
        name: "Test 1",
        email: `${one}@example.invalid`,
        role: "TEACHER",
      },
      {
        id: two,
        name: "Test 2",
        email: `${two}@example.invalid`,
        role: "TEACHER",
      },
    ],
  });
  await admin.workspace.createMany({
    data: [
      { id: ws1, ownerId: one, slug: ws1, name: "Test 1" },
      { id: ws2, ownerId: two, slug: ws2, name: "Test 2" },
    ],
  });
  await admin.teacherProvisioning.create({
    data: {
      id: provisioningId,
      userId: one,
      workspaceId: ws1,
      createdById: two,
      tokenHash: `token-${suffix}`,
      expiresAt: new Date(Date.now() + 60_000),
      status: "ACTIVATED",
    },
  });
});
afterAll(async () => {
  await admin.teacherProvisioning.deleteMany({ where: { id: provisioningId } });
  await admin.workspace.deleteMany({ where: { id: { in: [ws1, ws2] } } });
  await admin.user.deleteMany({ where: { id: { in: [one, two] } } });
  await admin.$disconnect();
  await db.$disconnect();
});
it("resolves a teacher workspace through provisioning before entering tenant RLS", async () => {
  const workspace = await getTeacherWorkspace({ id: one, role: "TEACHER" });
  expect(workspace.id).toBe(ws1);
  await expect(
    getTeacherWorkspace({ id: two, role: "TEACHER" }),
  ).rejects.toMatchObject({ code: "WORKSPACE_NOT_FOUND" });
});
it("uses a non-owner runtime role and denies missing/cross-tenant context", async () => {
  const [role] = await db.$queryRaw<
    { rolsuper: boolean; rolbypassrls: boolean }[]
  >`SELECT rolsuper,rolbypassrls FROM pg_roles WHERE rolname=current_user`;
  expect(role).toEqual({ rolsuper: false, rolbypassrls: false });
  expect(
    await db.workspace.findMany({ where: { id: { in: [ws1, ws2] } } }),
  ).toEqual([]);
  expect(
    (
      await tenantTransaction({ id: one, role: "TEACHER" }, ws1, (tx) =>
        tx.workspace.findMany(),
      )
    ).map((w) => w.id),
  ).toEqual([ws1]);
  expect(
    await tenantTransaction({ id: one, role: "TEACHER" }, ws2, (tx) =>
      tx.workspace.findMany(),
    ),
  ).toEqual([]);
  expect(
    (
      await tenantTransaction({ id: one, role: "TEACHER" }, ws2, (tx) =>
        tx.workspace.updateMany({
          where: { id: ws2 },
          data: { name: "forbidden" },
        }),
      )
    ).count,
  ).toBe(0);
  expect(await db.workspace.findMany()).toEqual([]);
});

it("enforces M01 profile RLS and the single-Admin invariant", async () => {
  const adminOne = `admin-one-${suffix}`;
  const adminTwo = `admin-two-${suffix}`;
  await admin.userProfile.createMany({
    data: [
      { userId: one, locale: "vi", timezone: "Asia/Ho_Chi_Minh" },
      { userId: two, locale: "zh-CN", timezone: "Asia/Shanghai" },
    ],
  });
  try {
    expect(
      await actorTransaction({ id: one, role: "TEACHER" }, (tx) =>
        tx.userProfile.findMany({ orderBy: { userId: "asc" } }),
      ),
    ).toEqual([expect.objectContaining({ userId: one, locale: "vi" })]);

    const existingAdmin = await admin.user.findFirst({
      where: { role: "ADMIN", status: { not: "DELETED" } },
      select: { id: true },
    });
    if (!existingAdmin)
      await admin.user.create({
        data: {
          id: adminOne,
          name: "Admin test",
          email: `${adminOne}@example.invalid`,
          emailVerified: true,
          phoneE164: "+84900000001",
          role: "ADMIN",
          status: "ACTIVE",
        },
      });
    await expect(
      admin.user.create({
        data: {
          id: adminTwo,
          name: "Admin test 2",
          email: `${adminTwo}@example.invalid`,
          emailVerified: true,
          phoneE164: "+84900000002",
          role: "ADMIN",
          status: "ACTIVE",
        },
      }),
    ).rejects.toThrow();
  } finally {
    await admin.userProfile.deleteMany({
      where: { userId: { in: [one, two] } },
    });
    await admin.user.deleteMany({
      where: { id: { in: [adminOne, adminTwo] } },
    });
  }
});
it("round-trips a private S3 object", async () => {
  await ensureBucket();
  const key = `integration/${suffix}.txt`;
  try {
    await storage.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: "QLLH 中文 tiếng Việt",
        ContentType: "text/plain",
      }),
    );
    const result = await storage.send(
      new GetObjectCommand({ Bucket: bucket, Key: key }),
    );
    expect(await result.Body?.transformToString()).toBe("QLLH 中文 tiếng Việt");
    const anon = await fetch(`${process.env.S3_ENDPOINT}/${bucket}/${key}`);
    expect(anon.status).toBe(403);
  } finally {
    await storage.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
  }
});
it(
  "delivers a queued email through the worker to Mailpit",
  { timeout: 60_000 },
  async () => {
    const boss = await queue();
    const subject = `QLLH smoke ${suffix}`;
    // Các file M02 chạy trước đẩy nhiều thư outbox vào cùng queue; ưu tiên thư
    // kiểm tra để không phải xếp sau cả hàng đợi (worker lấy job theo priority).
    const id = await boss.send(
      "email",
      {
        to: "smoke@example.invalid",
        subject,
        text: "Infrastructure test only",
      },
      { priority: 10 },
    );
    expect(id).toBeTruthy();
    try {
      await expect
        .poll(
          async () => {
            // Tìm theo tiêu đề: danh sách mặc định chỉ có 50 thư mới nhất.
            const r = await fetch(
              `http://localhost:8025/api/v1/search?query=${encodeURIComponent(`subject:"${subject}"`)}`,
            );
            const data = (await r.json()) as {
              messages: { Subject: string }[];
            };
            return data.messages.some((m) => m.Subject === subject);
          },
          { timeout: 45_000 },
        )
        .toBe(true);
    } finally {
      await boss.stop();
    }
    logger.info("integration mail verified");
  },
);
