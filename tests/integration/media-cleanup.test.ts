import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";
import { createDatabaseClient, db, systemTransaction } from "@qllh/database";
import { cleanupOrphanMedia } from "@qllh/services";

/*
 * Tác vụ dọn ảnh mồ côi chạy trong ngữ cảnh SYSTEM (RLS hẹp). Dữ liệu do test
 * tự tạo bằng owner client và được dọn sau khi chạy.
 */
const url = new URL(process.env.DATABASE_URL!);
url.username = "qllh";
url.password = process.env.DB_PASSWORD!;
const owner = createDatabaseClient(url.toString());

const suffix = randomUUID().slice(0, 8);
const userId = `it-media-user-${suffix}`;
const requestId = `it-media-request-${suffix}`;
const now = new Date();
const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000);

const assets = {
  stalePending: { status: "PENDING", purpose: "AVATAR", updatedAt: daysAgo(2) },
  freshPending: { status: "PENDING", purpose: "AVATAR", updatedAt: now },
  oldOrphan: { status: "ORPHANED", purpose: "AVATAR", updatedAt: daysAgo(8) },
  readyAvatar: { status: "READY", purpose: "AVATAR", updatedAt: daysAgo(30) },
  unlinkedSupport: {
    status: "READY",
    purpose: "SUPPORT_ATTACHMENT",
    updatedAt: daysAgo(8),
  },
  linkedSupport: {
    status: "READY",
    purpose: "SUPPORT_ATTACHMENT",
    updatedAt: daysAgo(8),
  },
} as const;
const idOf = (name: keyof typeof assets) => `it-media-${name}-${suffix}`;

beforeAll(async () => {
  await owner.user.create({
    data: {
      id: userId,
      name: "IT Media",
      email: `${userId}@example.invalid`,
      role: "TEACHER",
    },
  });
  for (const [name, asset] of Object.entries(assets))
    await owner.mediaAsset.create({
      data: {
        id: idOf(name as keyof typeof assets),
        ownerUserId: userId,
        purpose: asset.purpose,
        status: asset.status,
        objectKey: `quarantine/it/${suffix}/${name}.png`,
        extension: "png",
        declaredMime: "image/png",
        updatedAt: asset.updatedAt,
      },
    });
  await owner.supportRequest.create({
    data: {
      id: requestId,
      requesterId: userId,
      subject: "Integration test",
      content: "Attachment must survive cleanup",
      attachments: { create: { mediaAssetId: idOf("linkedSupport") } },
    },
  });
});

afterAll(async () => {
  await owner.supportRequest.deleteMany({ where: { id: requestId } });
  await owner.mediaAsset.deleteMany({ where: { ownerUserId: userId } });
  await owner.user.deleteMany({ where: { id: userId } });
  await owner.$disconnect();
  await db.$disconnect();
});

it("deletes only orphaned media and keeps images still in use", async () => {
  await cleanupOrphanMedia(now);
  const rows = await owner.mediaAsset.findMany({
    where: { ownerUserId: userId },
    select: { id: true, status: true },
  });
  const status = Object.fromEntries(rows.map((row) => [row.id, row.status]));
  expect(status[idOf("stalePending")]).toBe("DELETED");
  expect(status[idOf("oldOrphan")]).toBe("DELETED");
  expect(status[idOf("unlinkedSupport")]).toBe("DELETED");
  expect(status[idOf("freshPending")]).toBe("PENDING");
  expect(status[idOf("readyAvatar")]).toBe("READY");
  // Ảnh đang gắn với yêu cầu hỗ trợ không bao giờ bị coi là mồ côi.
  expect(status[idOf("linkedSupport")]).toBe("READY");
});

it("lets the SYSTEM context mark media deleted but nothing else", async () => {
  await expect(
    systemTransaction(`it-${suffix}`, (tx) =>
      tx.mediaAsset.update({
        where: { id: idOf("freshPending") },
        data: { status: "READY" },
      }),
    ),
  ).rejects.toThrow();
  await expect(
    systemTransaction(`it-${suffix}`, (tx) =>
      tx.mediaAsset.delete({ where: { id: idOf("freshPending") } }),
    ),
  ).rejects.toThrow();
});
