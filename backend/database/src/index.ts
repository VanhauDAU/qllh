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
