import { createServer } from "node:http";
import { db, Prisma } from "@qllh/database";
import {
  logger,
  newQueue,
  mailer,
  mailSchema,
  ensureBucket,
  processAvatarAsset,
  processSupportAsset,
  cleanupOrphanMedia,
  scannerReady,
  isVirusScanEnabled,
  runM01LifecycleSweep,
  sha256,
  m02EmailForOutbox,
  m02NotificationsForOutbox,
  runM02AdmissionSweep,
} from "@qllh/services";
const boss = newQueue();
boss.on("error", (err) => logger.error({ err }, "worker queue error"));
await boss.start();
await ensureBucket();

const mediaRoles = ["ADMIN", "TEACHER", "STUDENT"] as const;

/** Dữ liệu job xử lý ảnh: id ảnh và chủ sở hữu (để đọc dưới RLS). */
function mediaJob(payload: Record<string, unknown>) {
  return {
    assetId: String(payload.assetId ?? ""),
    ownerUserId: String(payload.ownerUserId ?? ""),
    ownerRole: String(payload.ownerRole ?? ""),
  };
}

function readMediaJob(data: unknown) {
  const job = mediaJob((data ?? {}) as Record<string, unknown>);
  const role = mediaRoles.find((value) => value === job.ownerRole);
  if (!job.assetId || !job.ownerUserId || !role) {
    // Sự kiện cũ không có chủ sở hữu: không đọc được dưới RLS, người dùng tải lại.
    logger.warn({ assetId: job.assetId }, "media job without owner skipped");
    return null;
  }
  return {
    assetId: job.assetId,
    ownerUserId: job.ownerUserId,
    ownerRole: role,
  };
}

function emailForOutbox(event: { type: string; payload: unknown }) {
  const payload = event.payload as Record<string, unknown>;
  const appUrl = process.env.BETTER_AUTH_URL ?? "http://localhost:3000";
  if (event.type === "identity.teacher.activation.requested")
    return {
      to: String(payload.email),
      subject: "QLLH · Kích hoạt tài khoản giáo viên / 激活教师账号",
      text: `${appUrl}/giaovien/activate?token=${encodeURIComponent(String(payload.token))}`,
    };
  if (event.type === "identity.admin.activation.requested")
    return {
      to: String(payload.email),
      subject: "QLLH · Kích hoạt tài khoản quản trị / 激活管理员账号",
      text: `${appUrl}/admin/activate?token=${encodeURIComponent(String(payload.token))}`,
    };
  if (event.type === "identity.account.locked" && payload.email)
    return {
      to: String(payload.email),
      subject: "QLLH · Tài khoản đã bị khóa / 账号已锁定",
      text: "Tài khoản của bạn đã bị khóa. Vui lòng liên hệ quản trị viên. / 您的账号已被锁定，请联系管理员。",
    };
  if (event.type === "identity.account.unlocked" && payload.email)
    return {
      to: String(payload.email),
      subject: "QLLH · Tài khoản đã được mở khóa / 账号已解锁",
      text: "Tài khoản đã được mở khóa. Vui lòng đăng nhập lại. / 账号已解锁，请重新登录。",
    };
  if (event.type === "identity.teacher.activated" && payload.email)
    return {
      to: String(payload.email),
      subject: "QLLH · Tài khoản đã kích hoạt / 账号已激活",
      text: "Tài khoản của bạn đã được kích hoạt. / 您的账号已激活。",
    };
  if (event.type === "identity.account.deletion.requested" && payload.email)
    return {
      to: String(payload.email),
      subject: "QLLH · Đã nhận yêu cầu xóa tài khoản / 已收到账号删除申请",
      text: "Yêu cầu xóa tài khoản đã được ghi nhận. / 账号删除申请已记录。",
    };
  if (event.type === "identity.account.deletion.cancelled" && payload.email)
    return {
      to: String(payload.email),
      subject: "QLLH · Đã hủy yêu cầu xóa / 删除申请已取消",
      text: "Yêu cầu xóa tài khoản đã được hủy. / 账号删除申请已取消。",
    };
  if (event.type === "identity.role-change.consent.requested" && payload.email)
    return {
      to: String(payload.email),
      subject: "QLLH · Xác nhận đổi vai trò / 确认角色变更",
      text: `${appUrl}/role-change/consent?token=${encodeURIComponent(String(payload.token))}`,
    };
  return null;
}

await boss.work("outbox-dispatch", async () => {
  const events = await db.outboxEvent.findMany({
    where: { publishedAt: null },
    orderBy: { occurredAt: "asc" },
    take: 25,
  });
  for (const event of events) {
    const safePayload = {
      ...(event.payload as Record<string, unknown>),
    };
    delete safePayload.token;
    try {
      // M02: token thô sinh tại đây (khớp tokenVersion), không nằm trong outbox.
      const email = emailForOutbox(event) ?? (await m02EmailForOutbox(event));
      if (event.type === "media.avatar.uploaded") {
        const payload = event.payload as Record<string, unknown>;
        await boss.send("media-process-avatar", mediaJob(payload), {
          singletonKey: event.id,
        });
      } else if (event.type === "media.support.uploaded") {
        const payload = event.payload as Record<string, unknown>;
        await boss.send("media-process-support", mediaJob(payload), {
          singletonKey: event.id,
        });
      }
      if (event.type.startsWith("m02.")) await m02NotificationsForOutbox(event);
      if (email && !event.type.startsWith("media."))
        await boss.send(
          "email",
          { ...email, outboxEventId: event.id, templateKey: event.type },
          // Admin gửi lại (ADMIN-023) đặt lại publishedAt: lượt phát mới có khóa mới.
          { singletonKey: `${event.id}:${event.attempts}` },
        );
      await db.outboxEvent.updateMany({
        where: { id: event.id, publishedAt: null },
        data: {
          publishedAt: new Date(),
          attempts: { increment: 1 },
          lastError: null,
          payload: safePayload as Prisma.InputJsonObject,
        },
      });
    } catch (error) {
      await db.outboxEvent.update({
        where: { id: event.id },
        data: {
          attempts: { increment: 1 },
          lastError:
            error instanceof Error ? error.message.slice(0, 500) : "unknown",
        },
      });
      throw error;
    }
  }
});

await boss.work("media-process-avatar", async (jobs) => {
  for (const job of jobs) {
    const data = readMediaJob(job.data);
    if (data) await processAvatarAsset(data.assetId, data);
  }
});

await boss.work("media-process-support", async (jobs) => {
  for (const job of jobs) {
    const data = readMediaJob(job.data);
    if (data) await processSupportAsset(data.assetId, data);
  }
});

await boss.work("m01-lifecycle-sweep", async () => {
  const [identity, media] = await Promise.all([
    runM01LifecycleSweep(),
    cleanupOrphanMedia(),
  ]);
  logger.info({ identity, media }, "M01 lifecycle sweep completed");
});

// --- M02: hết hạn lời mời, nhắc hạn, dọn đơn chưa xác minh (mỗi phút) ---
await boss.work("m02-admission-sweep", async () => {
  const result = await runM02AdmissionSweep();
  logger.info(result, "M02 admission sweep completed");
});

await boss.work("email", async (jobs) => {
  for (const job of jobs) {
    const data = mailSchema.parse(job.data);
    const { outboxEventId, templateKey, ...message } = data;
    const recipientHash = sha256(data.to);
    const [local, domain = ""] = data.to.split("@");
    const recipientMask = `${local.slice(0, 2)}***@${domain}`;
    if (outboxEventId && templateKey)
      await db.emailDelivery.upsert({
        where: {
          outboxEventId_templateKey_recipientHash: {
            outboxEventId,
            templateKey,
            recipientHash,
          },
        },
        create: {
          outboxEventId,
          templateKey,
          recipientHash,
          recipientMask,
          attempts: 1,
        },
        update: { status: "PENDING", attempts: { increment: 1 } },
      });
    try {
      await mailer.sendMail({
        ...message,
        from: process.env.SMTP_FROM ?? "QLLH <hello@qllh.local>",
        messageId: `<${job.id}@qllh.local>`,
      });
      if (outboxEventId && templateKey)
        await db.emailDelivery.update({
          where: {
            outboxEventId_templateKey_recipientHash: {
              outboxEventId,
              templateKey,
              recipientHash,
            },
          },
          data: { status: "SENT", lastErrorCode: null, nextRetryAt: null },
        });
      logger.info({ jobId: job.id }, "email delivered");
    } catch (error) {
      if (outboxEventId && templateKey)
        await db.emailDelivery.update({
          where: {
            outboxEventId_templateKey_recipientHash: {
              outboxEventId,
              templateKey,
              recipientHash,
            },
          },
          data: {
            status: "FAILED_RETRYABLE",
            lastErrorCode: "SMTP_DELIVERY_FAILED",
            nextRetryAt: new Date(Date.now() + 60_000),
          },
        });
      throw error;
    }
  }
});

const outboxTimer = setInterval(() => {
  void boss.send("outbox-dispatch", null, { singletonKey: "m01-outbox-poll" });
}, 5000);
outboxTimer.unref();
const lifecycleTimer = setInterval(() => {
  void boss.send("m01-lifecycle-sweep", null, {
    singletonKey: "m01-lifecycle-sweep",
  });
}, 60_000);
lifecycleTimer.unref();
const admissionTimer = setInterval(() => {
  void boss.send("m02-admission-sweep", null, {
    singletonKey: "m02-admission-sweep",
  });
}, 60_000);
admissionTimer.unref();
await boss.send("outbox-dispatch", null, { singletonKey: "m01-outbox-start" });
await boss.send("m01-lifecycle-sweep", null, {
  singletonKey: "m01-lifecycle-start",
});
const server = createServer(async (_req, res) => {
  try {
    await db.$queryRaw`SELECT 1`;
    await boss.getQueue("email");
    // Admin tắt quét virus thì có thể dừng ClamAV mà worker vẫn khỏe.
    if (await isVirusScanEnabled()) await scannerReady();
    res.writeHead(200).end("ok");
  } catch {
    res.writeHead(503).end("unavailable");
  }
}).listen(3001, "0.0.0.0");
for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.on(signal, async () => {
    server.close();
    clearInterval(outboxTimer);
    clearInterval(lifecycleTimer);
    clearInterval(admissionTimer);
    await boss.stop();
    await db.$disconnect();
    process.exit(0);
  });
logger.info("QLLH worker ready");
