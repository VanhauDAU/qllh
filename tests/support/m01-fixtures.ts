import { loadEnvFile } from "node:process";
import { signInThrottleKeys } from "@qllh/backend/sign-in-throttle";
import { createDatabaseClient } from "@qllh/database";
import { emailTokenFromOutbox, sha256 } from "@qllh/services";
import { cleanupM02 } from "./m02-fixtures";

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

/**
 * Admin hiện có, hoặc một Admin tạm (chỉ khi database chưa có Admin thật).
 * Không dùng lại Admin tạm của test khác: test đó dọn Admin của mình trong khi
 * bản ghi của test này còn tham chiếu (lỗi khóa ngoại khi chạy song song).
 */
export async function fixtureAdmin(suffix: string) {
  const existing = await owner.user.findFirst({
    where: {
      role: "ADMIN",
      status: { not: "DELETED" },
      NOT: { id: { startsWith: "e2e-admin-" } },
    },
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
    select: { id: true, email: true },
  });
  const userIds = users.map((user) => user.id);
  // Challenge/bộ đếm giới hạn phiên và đăng nhập sai gắn với tài khoản tạm.
  await owner.verification.deleteMany({
    where: {
      identifier: { in: userIds.map((id) => `session-cap:${id}`) },
    },
  });
  await owner.rateLimit.deleteMany({
    where: {
      key: {
        in: users.flatMap((user) => [
          `m01-session-cap:${sha256(user.email)}`,
          ...signInThrottleKeys(user.email, "local").slice(0, 2),
        ]),
      },
    },
  });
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
  await cleanupM02(owner, workspaceIds, userIds);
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

/** Đăng nhập trực tiếp qua Better Auth, giả lập một thiết bị riêng. */
export async function signInAs(
  email: string,
  password: string,
  device: string,
) {
  const { getAuth } = await import("@qllh/backend/auth");
  return getAuth().api.signInEmail({
    body: { email, password },
    headers: new Headers({ "user-agent": device }),
  });
}

/** Mời và kích hoạt một giáo viên tạm có mật khẩu (dùng cho test đăng nhập). */
export async function activeTeacher(
  suffix: string,
  name: string,
  password: string,
) {
  const { activateTeacher } = await import("@qllh/backend/m01");
  const { provisionTeacher } = await import("@qllh/services");
  const ids = fixtureIds(suffix);
  const adminId = await fixtureAdmin(suffix);
  const phone = () =>
    `+849${Math.floor(10_000_000 + Math.random() * 89_999_999)}`;
  const created = await provisionTeacher(
    { id: adminId, role: "ADMIN", requestId: ids.requestId },
    {
      name: `Giáo viên ${name}`,
      email: ids.email(name),
      phoneE164: phone(),
      workspaceName: `Lớp ${name} ${suffix}`,
      workspaceSlug: `e2e-${name}-${suffix}`,
    },
  );
  const payload = await takeOutbox(
    suffix,
    "identity.teacher.activation.requested",
    ids.email(name),
  );
  await activateTeacher({
    token: String(
      emailTokenFromOutbox("identity.teacher.activation.requested", payload) ??
        "",
    ),
    password,
    phone: phone(),
    locale: "vi",
    timezone: "Asia/Ho_Chi_Minh",
    requestId: ids.requestId,
  });
  await quiesce(suffix);
  return { ...created, email: ids.email(name) };
}
