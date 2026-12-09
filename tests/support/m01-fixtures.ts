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

/** Admin tạm dùng chung khi database chưa có Admin thật (database CI mới). */
export const SHARED_ADMIN_ID = "e2e-admin-shared";

const findAdmin = () =>
  owner.user.findFirst({
    where: { role: "ADMIN", status: { not: "DELETED" } },
    select: { id: true },
  });

/**
 * Admin thật nếu database có; nếu không, một Admin tạm dùng chung cho mọi
 * test (database chỉ cho phép một Admin hoạt động). Dọn từng test không xóa
 * Admin này vì test chạy song song còn tham chiếu; `removeSharedAdmin` xóa nó
 * sau khi toàn bộ test kết thúc (global teardown của Vitest và Playwright).
 */
export async function fixtureAdmin(suffix: string) {
  void suffix; // Giữ tham số cho các test hiện có; Admin không gắn với test nào.
  const existing = await findAdmin();
  if (existing) return existing.id;
  try {
    await owner.user.create({
      data: {
        id: SHARED_ADMIN_ID,
        name: "E2E Admin",
        email: `${SHARED_ADMIN_ID}@example.invalid`,
        role: "ADMIN",
        status: "ACTIVE",
        emailVerified: true,
        phoneE164: "+84900000009",
      },
    });
    return SHARED_ADMIN_ID;
  } catch (error) {
    // Worker khác vừa tạo cùng lúc (khóa chính hoặc ràng buộc một Admin).
    const created = await findAdmin();
    if (!created) throw error;
    return created.id;
  }
}

/** Xóa Admin tạm dùng chung và mọi bản ghi còn tham chiếu tới nó. */
export async function removeSharedAdmin() {
  const id = SHARED_ADMIN_ID;
  const exists = await owner.user.findUnique({
    where: { id },
    select: { id: true },
  });
  if (!exists) return;
  const refs = await owner.$queryRaw<{ tableName: string; column: string }[]>`
    SELECT c.conrelid::regclass::text AS "tableName", a.attname AS "column"
    FROM pg_constraint c
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
    WHERE c.contype = 'f' AND c.confrelid = '"User"'::regclass`;
  for (const ref of refs)
    await owner.$executeRawUnsafe(
      `DELETE FROM ${ref.tableName} WHERE "${ref.column}" = $1`,
      id,
    );
  await owner.user.delete({ where: { id } });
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
  // Ảnh lớp READY được gắn vào lớp (FK Restrict): gỡ liên kết trước khi xóa ảnh.
  await owner.classroom.updateMany({
    where: { workspaceId: { in: workspaceIds }, imageAssetId: { not: null } },
    data: { imageAssetId: null },
  });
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
