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
  emailToken,
  emailTokenRef,
  type EmailTokenType,
  M02_LINK,
  M02_QUEUES,
  m02ClassImageJob,
  m02EmailsForOutbox,
  m02NotificationsForOutbox,
  m02TokenLink,
  runM02AdmissionSweep,
  runM02ClassImageJob,
  runM02DailyJobs,
  M03_QUEUES,
  m03EmailsForOutbox,
  m03NotificationsForOutbox,
  runM03DailyJobs,
  runM03ReminderSweep,
  M04_STORAGE_QUEUES,
  m04ObjectJob,
  processUploadedObject,
  readM04ObjectJob,
  runStorageDaily,
  runStorageSweep,
  M04_WORKER_QUEUES,
  m04EmailsForOutbox,
  m04NotificationsForOutbox,
  runM04JournalPublish,
} from "@qllh/services";
const boss = newQueue();
boss.on("error", (err) => logger.error({ err }, "worker queue error"));
await boss.start();
// Kho lỗi cấu hình (thiếu bucket/quyền) không làm sập worker: email, outbox và
// job khác vẫn chạy; job ảnh sẽ thử lại theo pg-boss.
await ensureBucket().catch((err: Error) =>
  logger.error({ error: err.message }, "storage setup failed"),
);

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

const appUrl = process.env.BETTER_AUTH_URL ?? "http://localhost:3000";

const tokenLinkPath: Record<EmailTokenType, string> = {
  "identity.teacher.activation.requested": "/giaovien/activate",
  "identity.admin.activation.requested": "/admin/activate",
  "identity.role-change.consent.requested": "/role-change/consent",
};

/** Link một lần, dựng lúc gửi: mã không nằm trong outbox lẫn job email. */
function tokenLink(type: EmailTokenType, subjectId: string, version: number) {
  const token = emailToken(type, subjectId, version);
  return `${appUrl}${tokenLinkPath[type]}?token=${encodeURIComponent(token)}`;
}

function emailForOutbox(event: { id: string; type: string; payload: unknown }) {
  const payload = event.payload as Record<string, unknown>;
  if (event.type in tokenLinkPath) {
    const ref = emailTokenRef(event.type, payload);
    if (!ref || !payload.email) {
      // Sự kiện cũ (mã thô đã bị xóa) không dựng lại được link: Admin gửi lời mời mới.
      logger.warn(
        { outboxEventId: event.id },
        "token email without reference skipped",
      );
      return null;
    }
    const subjects: Record<EmailTokenType, string> = {
      "identity.teacher.activation.requested":
        "QLLH · Kích hoạt tài khoản giáo viên / 激活教师账号",
      "identity.admin.activation.requested":
        "QLLH · Kích hoạt tài khoản quản trị / 激活管理员账号",
      "identity.role-change.consent.requested":
        "QLLH · Xác nhận đổi vai trò / 确认角色变更",
    };
    return {
      to: String(payload.email),
      subject: subjects[ref.type],
      text: "",
      tokenRef: { subjectId: ref.subjectId, version: ref.version },
    };
  }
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
  return null;
}

// M04: hàng đợi do `pnpm infra:init` tạo; thiếu thì báo rõ, không làm sập worker.
// Lượt `UPLOADED` bị bỏ qua lúc thiếu hàng đợi được quét lại sau 10 phút.
const m04Queues = [
  ...Object.values(M04_STORAGE_QUEUES),
  ...Object.values(M04_WORKER_QUEUES),
];
const m04Ready = (
  await Promise.all(m04Queues.map((name) => boss.getQueue(name)))
).every(Boolean);
if (!m04Ready)
  logger.error(
    { queues: m04Queues },
    "M04 queues missing: run `pnpm --filter @qllh/backend infra:init`",
  );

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
    // Sự kiện tạo trước bản sửa F-01 còn mã thô: không giữ lại sau khi phát.
    delete safePayload.token;
    try {
      // M02: chỉ gắn hash (khớp tokenVersion); mã thô dựng trong job email.
      const m01Email = emailForOutbox(event);
      const emails = m01Email
        ? [m01Email]
        : event.type.startsWith("m03.")
          ? await m03EmailsForOutbox(event)
          : event.type.startsWith("m04.")
            ? await m04EmailsForOutbox(event)
            : await m02EmailsForOutbox(event);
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
      // M02: ảnh lớp xử lý ở queue riêng, đọc dưới quyền giáo viên sở hữu.
      const classImage = m02ClassImageJob(event);
      if (classImage)
        await boss.send(M02_QUEUES.classImage, classImage, {
          singletonKey: event.id,
        });
      // M04: xác minh đối tượng vừa tải lên (thiết kế M04 8.3).
      const m04Object = m04ObjectJob(event);
      if (m04Object && m04Ready)
        await boss.send(M04_STORAGE_QUEUES.process, m04Object, {
          singletonKey: event.id,
        });
      if (event.type.startsWith("m02.")) await m02NotificationsForOutbox(event);
      // M03: lịch học, học viên, nhắc lịch (thiết kế M03 mục 12.3).
      if (event.type.startsWith("m03.")) await m03NotificationsForOutbox(event);
      // M04: chia sẻ, nhật ký, tệp bị từ chối, quota (thiết kế M04 mục 12.6).
      if (event.type.startsWith("m04.")) await m04NotificationsForOutbox(event);
      if (!event.type.startsWith("media."))
        for (const email of emails)
          await boss.send(
            "email",
            { ...email, outboxEventId: event.id, templateKey: event.type },
            // Admin gửi lại (ADMIN-023) đặt lại publishedAt: lượt phát mới có
            // khóa mới. Một sự kiện có thể gửi nhiều người (kết thúc lớp).
            {
              singletonKey: `${event.id}:${event.attempts}:${sha256(email.to)}`,
            },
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

// --- M02: ảnh lớp (sau m02.class.image_uploaded) ---
await boss.work(M02_QUEUES.classImage, async (jobs) => {
  for (const job of jobs)
    if (!(await runM02ClassImageJob(job.data)))
      logger.warn({ jobId: job.id }, "class image job without owner skipped");
});

// --- M02 hằng ngày: nhắc đơn/danh sách chờ treo, đối soát usage ---
await boss.work(M02_QUEUES.daily, async () => {
  const result = await runM02DailyJobs();
  for (const drift of result.usage.drifts)
    logger.warn(drift, "M02 workspace usage drift corrected");
  logger.info(
    {
      applicationReminders: result.applicationReminders,
      waitlistReminders: result.waitlistReminders,
      usageChecked: result.usage.checked,
      usageDrifts: result.usage.drifts.length,
    },
    "M02 daily jobs completed",
  );
});
// Lịch theo giờ Việt Nam; khóa dedupe theo ngày nên chạy bù không tạo trùng.
await boss.schedule(M02_QUEUES.daily, "30 6 * * *", null, {
  tz: "Asia/Ho_Chi_Minh",
});

// --- M02: hết hạn lời mời, nhắc hạn, dọn đơn chưa xác minh (mỗi phút) ---
await boss.work("m02-admission-sweep", async () => {
  const result = await runM02AdmissionSweep();
  logger.info(result, "M02 admission sweep completed");
});

// --- M03: nhắc lịch (mỗi 5 phút) và job hằng ngày ---
// Hàng đợi do `pnpm infra:init` tạo; thiếu thì báo rõ thay vì làm sập worker.
const m03Ready = (
  await Promise.all(
    Object.values(M03_QUEUES).map((name) => boss.getQueue(name)),
  )
).every(Boolean);
if (!m03Ready)
  logger.error(
    { queues: Object.values(M03_QUEUES) },
    "M03 queues missing: run `pnpm --filter @qllh/backend infra:init`",
  );
if (m03Ready) {
  await boss.work(M03_QUEUES.reminders, async () => {
    const result = await runM03ReminderSweep();
    logger.info(result, "M03 reminder sweep completed");
  });
  await boss.work(M03_QUEUES.daily, async () => {
    const result = await runM03DailyJobs();
    logger.info(result, "M03 daily jobs completed");
  });
  await boss.schedule(M03_QUEUES.daily, "35 6 * * *", null, {
    tz: "Asia/Ho_Chi_Minh",
  });
}

// --- M04 lưu trữ: xác minh, quét 5 phút, hằng ngày ---
if (m04Ready) {
  await boss.work(M04_STORAGE_QUEUES.process, async (jobs) => {
    for (const job of jobs) {
      const data = readM04ObjectJob(job.data);
      if (!data) continue;
      const result = await processUploadedObject({
        ...data,
        requestId: `job:${job.id}`,
      });
      if (result.status === "FAILED")
        logger.warn(
          { jobId: job.id, ...result },
          "M04 object processing will retry",
        );
    }
  });
  await boss.work(M04_STORAGE_QUEUES.sweep, async (jobs) => {
    const result = await runStorageSweep(`job:${jobs[0]?.id ?? "sweep"}`);
    logger.info(result, "M04 storage sweep completed");
  });
  await boss.work(M04_STORAGE_QUEUES.daily, async (jobs) => {
    const result = await runStorageDaily(`job:${jobs[0]?.id ?? "daily"}`);
    if (result.missing)
      logger.error(
        { missing: result.missing },
        "M04 objects missing in storage",
      );
    logger.info(result, "M04 storage daily completed");
  });
  await boss.schedule(M04_STORAGE_QUEUES.daily, "40 6 * * *", null, {
    tz: "Asia/Ho_Chi_Minh",
  });
  // Đăng nhật ký hẹn giờ + báo chia sẻ vừa bắt đầu (thiết kế M04 mục 8.11, 14).
  await boss.work(M04_WORKER_QUEUES.journalPublish, async (jobs) => {
    const result = await runM04JournalPublish(
      `job:${jobs[0]?.id ?? "journal-publish"}`,
    );
    if (result.journals.failed)
      logger.warn(result, "M04 scheduled journals failed to publish");
    logger.info(result, "M04 journal publish completed");
  });
}

await boss.work("email", async (jobs) => {
  for (const job of jobs) {
    const data = mailSchema.parse(job.data);
    const { outboxEventId, templateKey, tokenRef, ...message } = data;
    if (tokenRef && templateKey?.startsWith("m02.")) {
      // M02: nội dung có chỗ đặt M02_LINK; mã thô chỉ dựng ở đây, lúc gửi.
      const href = m02TokenLink(
        templateKey,
        tokenRef.subjectId,
        tokenRef.version,
      );
      if (!href) throw new Error("M02 token email without a known template");
      message.text = message.text.replace(M02_LINK, href);
    } else if (tokenRef) {
      if (!templateKey || !(templateKey in tokenLinkPath))
        throw new Error("token email without a known template");
      message.text = tokenLink(
        templateKey as EmailTokenType,
        tokenRef.subjectId,
        tokenRef.version,
      );
    }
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
const reminderTimer = setInterval(() => {
  if (m03Ready)
    void boss.send(M03_QUEUES.reminders, null, {
      singletonKey: M03_QUEUES.reminders,
    });
}, 5 * 60_000);
reminderTimer.unref();
const storageTimer = setInterval(() => {
  if (m04Ready)
    void boss.send(M04_STORAGE_QUEUES.sweep, null, {
      singletonKey: M04_STORAGE_QUEUES.sweep,
    });
}, 5 * 60_000);
storageTimer.unref();
const journalPublishTimer = setInterval(() => {
  if (m04Ready)
    void boss.send(M04_WORKER_QUEUES.journalPublish, null, {
      singletonKey: M04_WORKER_QUEUES.journalPublish,
    });
}, 60_000);
journalPublishTimer.unref();
if (m03Ready)
  await boss.send(M03_QUEUES.reminders, null, {
    singletonKey: "m03-reminders-start",
  });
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
    clearInterval(reminderTimer);
    clearInterval(storageTimer);
    clearInterval(journalPublishTimer);
    await boss.stop();
    await db.$disconnect();
    process.exit(0);
  });
logger.info("QLLH worker ready");
