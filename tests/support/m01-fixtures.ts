import { loadEnvFile } from "node:process";
import { createDatabaseClient } from "@qllh/database";

/*
 * Dữ liệu tạm cho E2E: mọi email/id chứa `suffix` và được dọn sau khi chạy.
 * Không phải seed: không có tài khoản nào tồn tại sau khi test kết thúc.
 */
loadEnvFile("backend/.env");
const url = new URL(process.env.DATABASE_URL!);
url.username = "qllh";
url.password = process.env.DB_PASSWORD!;
export const owner = createDatabaseClient(url.toString());

export function fixtureIds(suffix: string) {
  return {
    email: (name: string) => `e2e-${name}-${suffix}@example.invalid`,
    requestId: `e2e-${suffix}`,
  };
}

/** Admin hiện có, hoặc một Admin tạm (chỉ khi database chưa có Admin). */
export async function fixtureAdmin(suffix: string) {
  const existing = await owner.user.findFirst({
    where: { role: "ADMIN", status: { not: "DELETED" } },
    select: { id: true },
  });
  if (existing) return existing.id;
  const id = `e2e-admin-${suffix}`;
  await owner.user.create({
    data: {
      id,
      name: "E2E Admin",
      email: fixtureIds(suffix).email("admin"),
      role: "ADMIN",
      status: "ACTIVE",
      emailVerified: true,
      phoneE164: `+8490${String(Date.now()).slice(-7)}`,
    },
  });
  return id;
}

/** Lấy payload outbox mới nhất khớp `match`, rồi đánh dấu đã phát. */
export async function takeOutbox(suffix: string, type: string, match: string) {
  const [event] = await owner.$queryRaw<
    { payload: Record<string, unknown> }[]
  >`SELECT payload FROM "OutboxEvent"
    WHERE type = ${type} AND payload::text LIKE ${"%" + match + "%"}
    ORDER BY "occurredAt" DESC LIMIT 1`;
  await quiesce(suffix);
  return event?.payload;
}

export async function quiesce(suffix: string) {
  await owner.$executeRaw`UPDATE "OutboxEvent" SET "publishedAt" = now()
    WHERE "publishedAt" IS NULL AND payload::text LIKE ${"%" + suffix + "%"}`;
}

export async function cleanupFixtures(suffix: string) {
  await quiesce(suffix);
  const users = await owner.user.findMany({
    where: {
      OR: [{ email: { contains: suffix } }, { id: { contains: suffix } }],
    },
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
        { requestId: { contains: suffix } },
        { actorId: { in: userIds } },
        { targetId: { in: userIds } },
        { workspaceId: { in: workspaceIds } },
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
  await owner.workspaceProfile.deleteMany({
    where: { workspaceId: { in: workspaceIds } },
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
}

/**
 * Better Auth giới hạn đăng nhập theo IP; mọi lượt test local/CI đều từ
 * loopback nên xóa bộ đếm của riêng loopback trước khi test đăng nhập.
 */
export async function resetLoopbackSignInLimit() {
  await owner.rateLimit.deleteMany({
    where: {
      key: {
        in: ["127.0.0.1|/sign-in/email", "::1|/sign-in/email"],
      },
    },
  });
}
