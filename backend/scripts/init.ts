import { PgBoss } from "pg-boss";
import { db } from "@qllh/database";
import { ensureBucket } from "@qllh/services";
const boss = new PgBoss({ connectionString: process.env.DATABASE_URL });
await boss.start();
for (const queueName of [
  "email",
  "outbox-dispatch",
  "media-process-avatar",
  "media-process-support",
  "m01-lifecycle-sweep",
  // M02: hết hạn/nhắc lời mời, dọn đơn chưa xác minh (thiết kế 8.9).
  "m02-admission-sweep",
]) {
  await boss.createQueue(queueName, {
    retryLimit: 5,
    retryDelay: 15,
    retryBackoff: true,
  });
}
await db.$executeRawUnsafe("GRANT USAGE ON SCHEMA pgboss TO qllh_app");
await db.$executeRawUnsafe(
  "GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA pgboss TO qllh_app",
);
await db.$executeRawUnsafe(
  "GRANT USAGE,SELECT ON ALL SEQUENCES IN SCHEMA pgboss TO qllh_app",
);
await db.$executeRawUnsafe(
  "GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA pgboss TO qllh_app",
);
await ensureBucket();
await boss.stop();
await db.$disconnect();
