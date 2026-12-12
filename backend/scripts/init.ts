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
  // M02: xử lý ảnh lớp (m02.class.image_uploaded) và job hằng ngày (thiết kế 14).
  "m02-class-image",
  "m02-daily",
  // M03: sweeper nhắc lịch (mỗi 5 phút) và job hằng ngày (thiết kế M03 mục 14).
  "m03-reminders",
  "m03-daily",
  // M04: xác minh đối tượng, quét lưu trữ (5 phút) và job hằng ngày (thiết kế M04 mục 14).
  "m04-object-process",
  "m04-storage-sweep",
  "m04-storage-daily",
  // M04 worker: báo chia sẻ vừa bắt đầu (mỗi phút).
  "m04-share-starts",
  // M05: công bố bài hẹn giờ (mỗi phút), nhắc hạn nộp (mỗi 5 phút).
  "m05-assignment-publish",
  "m05-reminders",
  // M04 worker: mở nội dung chương trình đã hẹn (ADR 0015, mỗi phút).
  "m04-program-releases",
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
try {
  const { cors } = await ensureBucket();
  if (cors === "skipped")
    console.warn(
      "CORS chưa được đặt tự động: đặt CORS cho bucket trên dashboard R2.",
    );
} catch (err) {
  // Thông điệp đã nêu bucket/host/HTTP và cách sửa, không chứa bí mật.
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
}
await boss.stop();
await db.$disconnect();
