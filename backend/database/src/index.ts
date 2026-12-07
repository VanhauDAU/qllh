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
export type Actor = { id: string; role: "ADMIN" | "TEACHER" | "STUDENT" };
export async function tenantTransaction<T>(
  actor: Actor,
  workspaceId: string,
  work: (tx: Prisma.TransactionClient) => Promise<T>,
) {
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.user_id', ${actor.id}, true), set_config('app.workspace_id', ${workspaceId}, true)`;
    return work(tx);
  });
}
