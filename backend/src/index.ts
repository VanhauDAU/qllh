import { createServer } from "node:http";
import { db, m02ContextTransaction, Prisma } from "@qllh/database";
import { listenChannels, OUTBOX_CHANNEL } from "@qllh/database/listen";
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
  M02_SECRET,
  M02_QUEUES,
  studentCredentialSecret,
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
  brandSubject,
  EMAIL_BRAND,
  renderEmailHtml,
  runStorageDaily,
  runStorageSweep,
  M04_WORKER_QUEUES,
  m04EmailsForOutbox,
  m04NotificationsForOutbox,
  runM04ShareStarts,
  M05_QUEUES,
  m05CleanupForOutbox,
  m05NotificationsForOutbox,
  runM05ReminderSweep,
  runM05ScheduledPublish,
  runProgramReleases,
  emailPolicy,
  shouldEmailEvent,
  cleanupExpiredOAuthStates,
  integrationNotificationsForOutbox,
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

/** Chỗ đặt link một lần trong nội dung email M01; job email thay bằng link thật. */
const M01_LINK = "{{m01-link}}";

/** Giờ Việt Nam, dạng 10/12/2026 14:30 (GMT+7). */
function vnTime(value: unknown) {
  if (typeof value !== "string") return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const text = new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
  return `${text} (GMT+7)`;
}

const lines = (...parts: (string | null | false | undefined)[]) =>
  parts.filter(Boolean).join("\n\n");

type OutboxEmail = {
  to: string;
  subject: string;
  text: string;
  tokenRef?: { subjectId: string; version: number };
  actionLabel?: string;
  securityNote?: boolean;
};

function emailForOutbox(
  event: { id: string; type: string; payload: unknown },
  context: { workspaceName?: string },
): OutboxEmail | null {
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
    const expires = vnTime(payload.expiresAt);
    const content: Record<
      EmailTokenType,
      { subject: string; text: string; actionLabel: string }
    > = {
      "identity.teacher.activation.requested": {
        subject: "QLLH · Kích hoạt tài khoản giáo viên / 激活教师账号",
        text: lines(
          "Tài khoản giáo viên của bạn đã được tạo. Kích hoạt để bắt đầu quản lý khóa học, lớp học và học viên. / 您的教师账号已创建，激活后即可开始管理课程、班级和学员。",
          context.workspaceName &&
            `Workspace / 工作区: ${context.workspaceName}`,
          `Email đăng nhập / 登录邮箱: ${String(payload.email)}`,
          expires && `Hạn kích hoạt / 激活截止: ${expires}`,
          M01_LINK,
          "Liên kết chỉ dùng được một lần. Khi kích hoạt, bạn sẽ đặt số điện thoại và mật khẩu đăng nhập. / 链接仅可使用一次，激活时需设置手机号和登录密码。",
        ),
        actionLabel: "Kích hoạt tài khoản / 激活账号",
      },
      "identity.admin.activation.requested": {
        subject: "QLLH · Kích hoạt tài khoản quản trị / 激活管理员账号",
        text: lines(
          "Tài khoản quản trị hệ thống của bạn đã được tạo. Kích hoạt và đặt mật khẩu để bắt đầu. / 您的系统管理员账号已创建，请激活并设置密码。",
          `Email đăng nhập / 登录邮箱: ${String(payload.email)}`,
          M01_LINK,
          "Sau lần đăng nhập đầu tiên, bạn cần bật xác thực hai lớp (TOTP). / 首次登录后需开启双重验证（TOTP）。",
        ),
        actionLabel: "Kích hoạt quản trị viên / 激活管理员",
      },
      "identity.role-change.consent.requested": {
        subject: "QLLH · Xác nhận đổi vai trò / 确认角色变更",
        text: lines(
          "Có yêu cầu thay đổi vai trò tài khoản của bạn. Mở liên kết để xem chi tiết và xác nhận. / 您的账号有一项角色变更申请，请打开链接查看并确认。",
          M01_LINK,
          "Nếu bạn không đồng ý, chỉ cần không xác nhận; vai trò hiện tại được giữ nguyên. / 如不同意，请勿确认，当前角色保持不变。",
        ),
        actionLabel: "Xem và xác nhận / 查看并确认",
      },
    };
    return {
      to: String(payload.email),
      ...content[ref.type],
      securityNote: true,
      tokenRef: { subjectId: ref.subjectId, version: ref.version },
    };
  }
  if (!payload.email) return null;
  const to = String(payload.email);
  if (event.type === "identity.account.locked")
    return {
      to,
      subject: "QLLH · Tài khoản đã bị khóa / 账号已锁定",
      text: lines(
        "Tài khoản của bạn đã bị quản trị viên khóa tạm thời. Bạn sẽ không đăng nhập được cho đến khi tài khoản được mở khóa. / 您的账号已被管理员暂时锁定，解锁前无法登录。",
        "Vui lòng liên hệ quản trị viên nếu cần hỗ trợ. / 如需帮助，请联系管理员。",
      ),
      securityNote: true,
    };
  if (event.type === "identity.account.unlocked")
    return {
      to,
      subject: "QLLH · Tài khoản đã được mở khóa / 账号已解锁",
      text: lines(
        "Tài khoản của bạn đã được mở khóa. Bạn có thể đăng nhập lại bình thường. / 您的账号已解锁，可以正常登录。",
        `Đăng nhập / 登录: ${appUrl}`,
      ),
      securityNote: true,
    };
  if (event.type === "identity.teacher.activated")
    return {
      to,
      subject: "QLLH · Tài khoản đã kích hoạt / 账号已激活",
      text: lines(
        "Chúc mừng! Tài khoản giáo viên của bạn đã được kích hoạt thành công. / 恭喜！您的教师账号已成功激活。",
        context.workspaceName && `Workspace / 工作区: ${context.workspaceName}`,
        `Đăng nhập cổng giáo viên / 登录教师端: ${appUrl}/giaovien`,
      ),
      securityNote: true,
    };
  if (event.type === "identity.account.deletion.requested")
    return {
      to,
      subject: "QLLH · Đã nhận yêu cầu xóa tài khoản / 已收到账号删除申请",
      text: lines(
        "Yêu cầu xóa tài khoản của bạn đã được ghi nhận. / 您的账号删除申请已记录。",
        "Bạn vẫn có thể hủy yêu cầu trong thời gian chờ bằng cách đăng nhập và vào mục Tài khoản. / 等待期间，您可以登录并在“账号”页面撤销申请。",
      ),
      securityNote: true,
    };
  if (event.type === "identity.account.deletion.cancelled")
    return {
      to,
      subject: "QLLH · Đã hủy yêu cầu xóa / 删除申请已取消",
      text: lines(
        "Yêu cầu xóa tài khoản đã được hủy. Tài khoản của bạn tiếp tục hoạt động bình thường. / 账号删除申请已取消，账号继续正常使用。",
      ),
      securityNote: true,
    };
  return null;
}

/**
 * Thông tin trình bày chung của mọi email trong một sự kiện: tên workspace
 * (đọc dưới ngữ cảnh SYSTEM của workspace đó). Lỗi tra cứu không chặn email.
 */
async function emailContext(event: { id: string; payload: unknown }) {
  const payload = (event.payload ?? {}) as Record<string, unknown>;
  const workspaceId =
    typeof payload.workspaceId === "string" ? payload.workspaceId : "";
  if (!workspaceId) return {};
  try {
    const workspace = await m02ContextTransaction(
      { role: "SYSTEM", workspaceId, requestId: `outbox:${event.id}` },
      (tx) =>
        tx.workspace.findUnique({
          where: { id: workspaceId },
          select: { name: true },
        }),
    );
    return { workspaceName: workspace?.name ?? undefined };
  } catch (error) {
    logger.warn(
      { outboxEventId: event.id, error: (error as Error).message },
      "email workspace lookup failed",
    );
    return {};
  }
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

const m05Queues = Object.values(M05_QUEUES);
const m05Ready = (
  await Promise.all(m05Queues.map((name) => boss.getQueue(name)))
).every(Boolean);
if (!m05Ready)
  logger.error(
    { queues: m05Queues },
    "M05 queues missing: run `pnpm --filter @qllh/backend infra:init`",
  );

const policy = emailPolicy();
logger.info({ emailPolicy: policy }, "email policy");

/*
 * Realtime (ADR 0012): trigger trên OutboxEvent phát NOTIFY khi commit; worker
 * gửi ngay một job outbox-dispatch và đánh thức worker thay vì chờ chu kỳ 5 giây
 * (vẫn giữ làm dự phòng khi mất LISTEN). Cờ chặn gửi dồn khi nhiều giao dịch
 * commit liên tiếp: một job chưa chạy đã đọc được mọi sự kiện mới.
 */
const OUTBOX_BATCH = 25;
let outboxWakePending = false;
let outboxWorkerId = "";
function wakeOutbox() {
  if (outboxWakePending) return;
  outboxWakePending = true;
  boss
    .send("outbox-dispatch", null, { singletonKey: "m01-outbox-wake" })
    .then(() => {
      if (outboxWorkerId) boss.notifyWorker(outboxWorkerId);
    })
    .catch((error: unknown) => {
      outboxWakePending = false;
      logger.warn({ err: error }, "outbox wake failed");
    });
}

outboxWorkerId = await boss.work("outbox-dispatch", async () => {
  outboxWakePending = false;
  const events = await db.outboxEvent.findMany({
    where: { publishedAt: null },
    orderBy: { occurredAt: "asc" },
    take: OUTBOX_BATCH,
  });
  // Lô đầy: còn sự kiện chờ, chạy tiếp ngay sau lô này.
  if (events.length === OUTBOX_BATCH) wakeOutbox();
  for (const event of events) {
    const safePayload = {
      ...(event.payload as Record<string, unknown>),
    };
    // Sự kiện tạo trước bản sửa F-01 còn mã thô: không giữ lại sau khi phát.
    delete safePayload.token;
    try {
      // M02: chỉ gắn hash (khớp tokenVersion); mã thô dựng trong job email.
      // ADR 0010: chỉ dựng email thiết yếu (EMAIL_POLICY=all gửi tất cả).
      const wantsEmail =
        !event.type.startsWith("media.") &&
        shouldEmailEvent(event.type, event.payload, policy);
      const context = wantsEmail ? await emailContext(event) : {};
      const m01Email = wantsEmail ? emailForOutbox(event, context) : null;
      const recipientName =
        m01Email &&
        typeof (event.payload as Record<string, unknown>).name === "string"
          ? String((event.payload as Record<string, unknown>).name)
          : undefined;
      const emails = (
        !wantsEmail
          ? []
          : m01Email
            ? [{ ...m01Email, recipientName }]
            : event.type.startsWith("m03.")
              ? await m03EmailsForOutbox(event)
              : event.type.startsWith("m04.")
                ? await m04EmailsForOutbox(event)
                : await m02EmailsForOutbox(event)
      ).map((email) => ({ ...context, ...email }));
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
      // M05: bài tập, bài nộp, kết quả (thiết kế M05 mục 12.7); dọn tệp của bài đã thay.
      if (event.type.startsWith("m05.")) {
        await m05NotificationsForOutbox(event);
        await m05CleanupForOutbox(event);
      }
      // Tích hợp Google: token hết hiệu lực → báo giáo viên (ADR 0008, mục 6.5).
      if (event.type.startsWith("integration."))
        await integrationNotificationsForOutbox(event);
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
  const [identity, media, oauthStates] = await Promise.all([
    runM01LifecycleSweep(),
    cleanupOrphanMedia(),
    // Phiên kết nối Google quá hạn 10 phút (thiết kế Google Meet mục 11).
    cleanupExpiredOAuthStates("job:oauth-state-cleanup"),
  ]);
  logger.info(
    { identity, media, oauthStates },
    "M01 lifecycle sweep completed",
  );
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
  // Báo chia sẻ vừa bắt đầu (thiết kế M04 mục 14).
  await boss.work(M04_WORKER_QUEUES.shareStarts, async (jobs) => {
    const result = await runM04ShareStarts(
      `job:${jobs[0]?.id ?? "share-starts"}`,
    );
    if (result.shares.emitted) logger.info(result, "M04 share starts emitted");
  });
  // Mở nội dung chương trình đã hẹn (ADR 0015): chỉ mở bản giáo viên đã chốt.
  await boss.work(M04_WORKER_QUEUES.programReleases, async (jobs) => {
    await runProgramReleases(`job:${jobs[0]?.id ?? "program-releases"}`, {
      onOutcome: (entry) =>
        entry.errorCode || entry.outcome === "FAILED"
          ? logger.warn(entry, "M04 program release did not complete")
          : logger.info(entry, "M04 program release processed"),
    });
  });
}

if (m05Ready) {
  // Công bố bài tập đã hẹn giờ (thiết kế M05 mục 8.2, 13).
  await boss.work(M05_QUEUES.assignmentPublish, async (jobs) => {
    const result = await runM05ScheduledPublish(
      `job:${jobs[0]?.id ?? "assignment-publish"}`,
      {
        onOutcome: (entry) => {
          if (entry.outcome === "retry" || entry.outcome === "failed")
            logger.warn(entry, "M05 scheduled assignment could not publish");
          else if (entry.outcome === "published")
            logger.info(entry, "M05 scheduled assignment published");
        },
      },
    );
    if (result.published || result.failed || result.retry)
      logger.info(result, "M05 scheduled assignment sweep");
  });
  // Nhắc hạn nộp trước 24 giờ và 1 giờ (thiết kế M05 mục 8.13).
  await boss.work(M05_QUEUES.reminders, async (jobs) => {
    const result = await runM05ReminderSweep(
      `job:${jobs[0]?.id ?? "assignment-reminders"}`,
      (failure) => logger.warn(failure, "M05 due reminder failed"),
    );
    if (result.assignments) logger.info(result, "M05 due reminder sweep");
    return result;
  });
}

await boss.work("email", async (jobs) => {
  for (const job of jobs) {
    const data = mailSchema.parse(job.data);
    const {
      outboxEventId,
      templateKey,
      tokenRef,
      secretRef,
      workspaceName,
      recipientName,
      actionLabel,
      securityNote,
      ...message
    } = data;
    if (secretRef) {
      // ADR 0009: mật khẩu tạm chỉ giải mã ở đây; hết hiệu lực thì bỏ email.
      const secret = await studentCredentialSecret(
        secretRef.workspaceId,
        secretRef.issueId,
        `email:${job.id}`,
      );
      if (!secret) {
        logger.info({ jobId: job.id }, "credential email skipped (stale)");
        continue;
      }
      message.text = message.text.replace(M02_SECRET, secret);
    }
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
      const href = tokenLink(
        templateKey as EmailTokenType,
        tokenRef.subjectId,
        tokenRef.version,
      );
      // Job tạo trước bản này có nội dung rỗng: chỉ gửi link như trước.
      message.text = message.text.includes(M01_LINK)
        ? message.text.replace(M01_LINK, href)
        : href;
    }
    const html = renderEmailHtml({
      subject: message.subject,
      text: message.text,
      workspaceName,
      recipientName,
      actionLabel,
      securityNote: securityNote ?? Boolean(tokenRef || secretRef),
      appUrl,
    });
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
        subject: brandSubject(message.subject),
        html,
        from: process.env.SMTP_FROM ?? `${EMAIL_BRAND} <hello@qllh.local>`,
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

const outboxListener = listenChannels({
  channels: [OUTBOX_CHANNEL],
  onNotify: () => wakeOutbox(),
  onConnect: ({ first }) => {
    logger.info({ first }, "outbox listener ready");
    // Nối lại sau khi rớt: có thể đã lỡ tín hiệu, quét ngay một lượt.
    if (!first) wakeOutbox();
  },
  onError: (error) => logger.warn({ err: error }, "outbox listener error"),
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
const shareStartsTimer = setInterval(() => {
  if (m04Ready)
    void boss.send(M04_WORKER_QUEUES.shareStarts, null, {
      singletonKey: M04_WORKER_QUEUES.shareStarts,
    });
}, 60_000);
shareStartsTimer.unref();
const assignmentPublishTimer = setInterval(() => {
  if (m05Ready)
    void boss.send(M05_QUEUES.assignmentPublish, null, {
      singletonKey: M05_QUEUES.assignmentPublish,
    });
}, 60_000);
assignmentPublishTimer.unref();
const assignmentReminderTimer = setInterval(() => {
  if (m05Ready)
    void boss.send(M05_QUEUES.reminders, null, {
      singletonKey: M05_QUEUES.reminders,
    });
}, 5 * 60_000);
assignmentReminderTimer.unref();
const programReleasesTimer = setInterval(() => {
  if (m04Ready)
    void boss.send(M04_WORKER_QUEUES.programReleases, null, {
      singletonKey: M04_WORKER_QUEUES.programReleases,
    });
}, 60_000);
programReleasesTimer.unref();
// Worker vừa khởi động lại: bắt kịp ngay các lịch đã qua mốc.
if (m04Ready)
  await boss.send(M04_WORKER_QUEUES.programReleases, null, {
    singletonKey: "m04-program-releases-start",
  });
if (m03Ready)
  await boss.send(M03_QUEUES.reminders, null, {
    singletonKey: "m03-reminders-start",
  });
if (m05Ready)
  await boss.send(M05_QUEUES.reminders, null, {
    singletonKey: "m05-reminders-start",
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
    await outboxListener.close();
    clearInterval(outboxTimer);
    clearInterval(lifecycleTimer);
    clearInterval(admissionTimer);
    clearInterval(reminderTimer);
    clearInterval(storageTimer);
    clearInterval(shareStartsTimer);
    clearInterval(assignmentPublishTimer);
    clearInterval(assignmentReminderTimer);
    clearInterval(programReleasesTimer);
    await boss.stop();
    await db.$disconnect();
    process.exit(0);
  });
logger.info("QLLH worker ready");
