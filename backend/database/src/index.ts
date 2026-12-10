import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, Prisma } from "./generated/prisma/client";
export { Prisma };
export type { PrismaClient };
const globalDb = globalThis as unknown as { qllhDb?: PrismaClient };
export function createDatabaseClient(url: string) {
  return new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
}
export const db =
  globalDb.qllhDb ??
  createDatabaseClient(
    process.env.DATABASE_URL ??
      "postgresql://qllh_app:local_application_password@localhost:55432/qllh",
  );
if (process.env.NODE_ENV !== "production") globalDb.qllhDb = db;
export type Actor = {
  id: string;
  role: "ADMIN" | "TEACHER" | "STUDENT";
  requestId?: string;
};

async function setActorContext(
  tx: Prisma.TransactionClient,
  actor: Actor,
  workspaceId?: string,
) {
  await tx.$executeRaw`SELECT
    set_config('app.user_id', ${actor.id}, true),
    set_config('app.actor_role', ${actor.role}, true),
    set_config('app.workspace_id', ${workspaceId ?? ""}, true),
    set_config('app.request_id', ${actor.requestId ?? ""}, true)`;
}

export async function actorTransaction<T>(
  actor: Actor,
  work: (tx: Prisma.TransactionClient) => Promise<T>,
) {
  return db.$transaction(async (tx) => {
    await setActorContext(tx, actor);
    return work(tx);
  });
}

export async function tenantTransaction<T>(
  actor: Actor,
  workspaceId: string,
  work: (tx: Prisma.TransactionClient) => Promise<T>,
) {
  return db.$transaction(async (tx) => {
    await setActorContext(tx, actor, workspaceId);
    return work(tx);
  });
}

/**
 * Ngữ cảnh cho tác vụ nền của hệ thống (worker), không gắn với người dùng.
 * RLS chỉ cấp cho 'SYSTEM' các quyền hẹp khai báo trong migration
 * `202612090001_media_system_maintenance`. Không dùng trong request web.
 */
export async function systemTransaction<T>(
  requestId: string,
  work: (tx: Prisma.TransactionClient) => Promise<T>,
) {
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT
      set_config('app.user_id', '', true),
      set_config('app.actor_role', 'SYSTEM', true),
      set_config('app.workspace_id', '', true),
      set_config('app.request_id', ${requestId}, true)`;
    return work(tx);
  });
}

/**
 * Ngữ cảnh RLS hẹp của M02 (ADR 0004, thiết kế M02 mục 6.3). Chỉ service đặt
 * sau khi đã xác thực/resolve: workspaceId không bao giờ lấy từ client.
 * - PUBLIC_ADMISSION: khách gửi đơn vào workspace resolve từ slug công khai.
 * - APPLICANT: người nộp đã mở liên kết email, gắn đúng một applicationId.
 * - INVITATION_ACCEPT: coordinator nhận lời mời (userId + email của tài khoản).
 * - SYSTEM: worker xử lý trong một workspace (khác systemTransaction quét chung).
 */
export type M02Context =
  | { role: "PUBLIC_ADMISSION"; workspaceId: string; requestId: string }
  | {
      role: "APPLICANT";
      workspaceId: string;
      applicationId: string;
      requestId: string;
    }
  | {
      role: "INVITATION_ACCEPT";
      workspaceId: string;
      userId: string;
      userEmail: string;
      requestId: string;
    }
  | { role: "SYSTEM"; workspaceId: string; requestId: string };

export async function m02ContextTransaction<T>(
  context: M02Context,
  work: (tx: Prisma.TransactionClient) => Promise<T>,
) {
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT
      set_config('app.user_id', ${"userId" in context ? context.userId : ""}, true),
      set_config('app.user_email', ${"userEmail" in context ? context.userEmail : ""}, true),
      set_config('app.actor_role', ${context.role}, true),
      set_config('app.workspace_id', ${context.workspaceId}, true),
      set_config('app.application_id', ${"applicationId" in context ? context.applicationId : ""}, true),
      set_config('app.request_id', ${context.requestId}, true)`;
    return work(tx);
  });
}

/** Học viên đọc dữ liệu của chính mình (lời mời theo email tài khoản). */
export async function studentTransaction<T>(
  actor: Actor & { email: string },
  work: (tx: Prisma.TransactionClient) => Promise<T>,
) {
  return db.$transaction(async (tx) => {
    await setActorContext(tx, actor);
    await tx.$executeRaw`SELECT set_config('app.user_email', ${actor.email.trim().toLowerCase()}, true)`;
    return work(tx);
  });
}

/**
 * Ngữ cảnh RLS `MEMBER` của M03 (ADR 0006 quyết định 5, thiết kế M03 mục 6.2):
 * học viên ghi vào workspace giáo viên (báo vắng, yêu cầu, đối soát, join).
 * Hàm tự xác minh membership thuộc `actor` bằng `m03_member_workspace` rồi mới
 * đặt `app.workspace_id` + `app.membership_id`; workspace không lấy từ client.
 * Trả `null` cho `work` không bao giờ chạy khi membership không thuộc actor —
 * service ánh xạ thành lỗi nghiệp vụ.
 */
export async function memberContextTransaction<T>(
  actor: Actor,
  membershipId: string,
  work: (
    tx: Prisma.TransactionClient,
    context: { workspaceId: string; membershipId: string },
  ) => Promise<T>,
): Promise<{ found: false } | { found: true; value: T }> {
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT
      set_config('app.user_id', ${actor.id}, true),
      set_config('app.actor_role', 'STUDENT', true),
      set_config('app.workspace_id', '', true),
      set_config('app.membership_id', '', true),
      set_config('app.request_id', ${actor.requestId ?? ""}, true)`;
    const [row] = await tx.$queryRaw<Array<{ workspaceId: string | null }>>`
      SELECT m03_member_workspace(${membershipId}) AS "workspaceId"`;
    if (!row?.workspaceId) return { found: false } as const;
    await tx.$executeRaw`SELECT
      set_config('app.actor_role', 'MEMBER', true),
      set_config('app.workspace_id', ${row.workspaceId}, true),
      set_config('app.membership_id', ${membershipId}, true)`;
    const value = await work(tx, {
      workspaceId: row.workspaceId,
      membershipId,
    });
    return { found: true, value } as const;
  });
}

let lockPool: import("pg").Pool | undefined;
async function advisoryLockPool() {
  if (!lockPool) {
    const { Pool } = await import("pg");
    lockPool = new Pool({
      connectionString:
        process.env.DATABASE_URL ??
        "postgresql://qllh_app:local_application_password@localhost:55432/qllh",
      max: 5,
      idleTimeoutMillis: 30_000,
    });
  }
  return lockPool;
}

/** Hết thời gian chờ khóa advisory (request khác cùng khóa giữ quá lâu). */
export class AdvisoryLockTimeout extends Error {
  constructor() {
    super("ADVISORY_LOCK_TIMEOUT");
    this.name = "AdvisoryLockTimeout";
  }
}

/**
 * Khóa advisory CẤP PHIÊN trên một kết nối riêng, KHÔNG mở transaction: dùng
 * khi phải gọi dịch vụ ngoài (Google) mà vẫn cần tuần tự hóa theo khóa
 * (ADR 0008 quyết định 6). Kết nối chết thì Postgres tự nhả khóa.
 * Chỉ giữ khóa, không đọc/ghi dữ liệu nghiệp vụ trên kết nối này.
 */
export async function withSessionAdvisoryLock<T>(
  key: string,
  work: () => Promise<T>,
  options: { waitMs?: number } = {},
): Promise<T> {
  const pool = await advisoryLockPool();
  const client = await pool.connect();
  let locked = false;
  try {
    await client.query(`SELECT set_config('statement_timeout', $1, false)`, [
      String(options.waitMs ?? 30_000),
    ]);
    try {
      await client.query(`SELECT pg_advisory_lock(hashtextextended($1, 0))`, [
        key,
      ]);
    } catch (error) {
      if ((error as { code?: string }).code === "57014")
        throw new AdvisoryLockTimeout();
      throw error;
    }
    locked = true;
    await client.query(`SELECT set_config('statement_timeout', '0', false)`);
    return await work();
  } finally {
    // Không nhả được khóa (hoặc chưa lấy được) → hủy kết nối để Postgres nhả.
    let destroy = !locked;
    if (locked)
      await client
        .query(`SELECT pg_advisory_unlock(hashtextextended($1, 0))`, [key])
        .catch(() => {
          destroy = true;
        });
    client.release(destroy);
  }
}
