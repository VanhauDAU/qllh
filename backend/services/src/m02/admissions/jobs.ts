/**
 * Job nền M02 ngoài email lời mời (thiết kế mục 14):
 * - nối outbox `m02.class.image_uploaded` sang queue xử lý ảnh lớp;
 * - email + thông báo khi lớp kết thúc làm hủy lời mời/đơn;
 * - nhắc hằng ngày: đơn chờ > 48 giờ, danh sách chờ > 30 ngày;
 * - đối soát và tự sửa bộ đếm `WorkspaceUsage` (người, khóa học, lớp học).
 *
 * Mọi đọc/ghi đi qua ngữ cảnh SYSTEM có workspace; quét xuyên workspace chỉ
 * dùng các policy SELECT `*_system_scan` (Application, Invitation,
 * WorkspaceUsage).
 */
import {
  actorTransaction,
  m02ContextTransaction,
  type Prisma,
} from "@qllh/database";
import { M02_LIMITS } from "@qllh/domain";
import { addSeconds, sha256 } from "../../m01/shared";
import { processClassImageAsset } from "../classrooms/media";
import { classroomUsageCounts } from "../classrooms/reconcile";
import { withCapacityLock } from "../shared/coordinator";
import { M02_EVENTS } from "../shared/events";
import { workspacePersonCount } from "../shared/occupancy";
import { record } from "./common";
import type { M02Email } from "./dispatch";

/** Tên queue pg-boss (tạo trong `backend/scripts/init.ts`). */
export const M02_QUEUES = {
  classImage: "m02-class-image",
  daily: "m02-daily",
} as const;

type OutboxLike = { id: string; type: string; payload: unknown };

function system<T>(
  workspaceId: string,
  requestId: string,
  work: (tx: Prisma.TransactionClient) => Promise<T>,
) {
  return m02ContextTransaction(
    { role: "SYSTEM", workspaceId, requestId },
    work,
  );
}

function scan<T>(
  requestId: string,
  work: (tx: Prisma.TransactionClient) => Promise<T>,
) {
  return system("", requestId, work);
}

const text = (value: unknown) => (typeof value === "string" ? value : "");

// ---------------------------------------------------------------------------
// Ảnh lớp: outbox → queue m02-class-image → processClassImageAsset
// ---------------------------------------------------------------------------

export type M02ClassImageJob = {
  assetId: string;
  ownerUserId: string;
  ownerRole: "TEACHER";
  workspaceId: string;
  classId: string;
};

/** Dữ liệu job từ sự kiện outbox; null nếu sự kiện thiếu chủ sở hữu/đối tượng. */
export function m02ClassImageJob(event: OutboxLike): M02ClassImageJob | null {
  if (event.type !== M02_EVENTS.classImageUploaded) return null;
  return readClassImageJob(event.payload);
}

function readClassImageJob(data: unknown): M02ClassImageJob | null {
  const payload = (data ?? {}) as Record<string, unknown>;
  const job = {
    assetId: text(payload.assetId),
    ownerUserId: text(payload.ownerUserId),
    ownerRole: text(payload.ownerRole),
    workspaceId: text(payload.workspaceId),
    classId: text(payload.classId),
  };
  if (
    !job.assetId ||
    !job.ownerUserId ||
    job.ownerRole !== "TEACHER" ||
    !job.workspaceId ||
    !job.classId
  )
    return null;
  return { ...job, ownerRole: "TEACHER" };
}

/**
 * Chạy một job ảnh lớp. Ảnh bị từ chối thì hàm xử lý đã chuyển REJECTED trước
 * khi ném lỗi; lần retry sau gặp trạng thái khác UPLOADED nên không làm gì.
 */
export async function runM02ClassImageJob(data: unknown) {
  const job = readClassImageJob(data);
  if (!job) return false;
  await processClassImageAsset(job.assetId, {
    ownerUserId: job.ownerUserId,
    ownerRole: job.ownerRole,
  });
  return true;
}

// ---------------------------------------------------------------------------
// Lớp kết thúc: báo người có lời mời bị thu hồi / đơn bị hủy (thiết kế 8.8)
// ---------------------------------------------------------------------------

type Locale = "vi" | "en" | "zh-CN";
const LOCALES: Locale[] = ["vi", "en", "zh-CN"];
/** null = chưa biết locale (hồ sơ người dùng nằm ngoài quyền SYSTEM): gửi cả ba. */
const asLocale = (value: string | null | undefined): Locale | null =>
  value === "vi" || value === "en" || value === "zh-CN" ? value : null;

type Recipient = {
  email: string;
  locale: Locale | null;
  userId: string | null;
  kind: "class_completed" | "class_completed_cancelled";
  target: {
    targetType: "Invitation" | "Application" | "Classroom";
    targetId: string;
  };
};

/**
 * Người bị ảnh hưởng bởi lần kết thúc lớp hiện tại. Kết thúc lớp ghi cùng một
 * mốc `lock.now` cho `completedAt`, `Invitation.endedAt` và
 * `Application.reviewedAt`, nên khớp mốc đó là đúng lần kết thúc này. Đơn chưa
 * xác minh không được email (địa chỉ chưa được chủ sở hữu xác nhận).
 */
async function completionAudience(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  classId: string,
  version: number,
  requestId: string,
) {
  const classroom = await tx.classroom.findFirst({
    where: { id: classId, workspaceId },
    select: { name: true, status: true, completedAt: true },
  });
  if (
    !classroom?.completedAt ||
    (classroom.status !== "COMPLETED" && classroom.status !== "ARCHIVED")
  )
    return null;
  // Bản lưu trữ có thể tăng version sau kết thúc; audit kết thúc gần nhất
  // xác định outbox này thuộc đúng lần kết thúc hiện tại.
  const latest = await tx.auditEvent.findFirst({
    where: {
      workspaceId,
      action: M02_EVENTS.classCompleted,
      targetType: "Classroom",
      targetId: classId,
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { after: true },
  });
  const latestVersion = (latest?.after ?? {}) as { version?: unknown };
  if (latestVersion.version !== version) return null;
  const at = classroom.completedAt;
  const [invitations, applications, memberships] = await Promise.all([
    tx.invitation.findMany({
      where: {
        workspaceId,
        classId,
        status: "REVOKED",
        endReason: "CLASS_COMPLETED",
        endedAt: at,
      },
      select: {
        id: true,
        emailNormalized: true,
        userId: true,
        applicationId: true,
      },
      orderBy: { id: "asc" },
    }),
    tx.application.findMany({
      where: {
        workspaceId,
        classId,
        status: "CANCELLED",
        publicReason: "CLASS_COMPLETED",
        reviewedAt: at,
        verifiedAt: { not: null },
      },
      select: {
        id: true,
        emailNormalized: true,
        userId: true,
        locale: true,
      },
      orderBy: { id: "asc" },
    }),
    tx.membership.findMany({
      where: {
        workspaceId,
        classId,
        status: "COMPLETED",
        endedAt: at,
        changes: {
          some: {
            source: "CLASS_COMPLETION",
            toStatus: "COMPLETED",
            effectiveAt: at,
          },
        },
      },
      select: {
        id: true,
        student: { select: { userId: true } },
        invitation: { select: { emailNormalized: true } },
      },
      orderBy: { id: "asc" },
    }),
  ]);
  const byEmail = new Map<string, Recipient>();
  const byUser = new Set<string>();
  // Học viên đã học nhận nội dung trung tính, ưu tiên hơn đơn/lời mời cũ.
  for (const membership of memberships) {
    const userId = membership.student.userId;
    if (!userId || byUser.has(userId)) continue;
    const profile = await actorTransaction(
      { id: userId, role: "STUDENT", requestId },
      async (ownTx) => ({
        user: await ownTx.user.findFirst({
          where: { id: userId },
          select: { email: true },
        }),
        profile: await ownTx.userProfile.findUnique({
          where: { userId },
          select: { locale: true },
        }),
      }),
    );
    const email = profile.user?.email ?? membership.invitation?.emailNormalized;
    if (!email) continue;
    byUser.add(userId);
    byEmail.set(email.toLowerCase(), {
      email,
      locale: asLocale(profile.profile?.locale),
      userId,
      kind: "class_completed",
      target: { targetType: "Classroom", targetId: classId },
    });
  }
  const appLocale = new Map(applications.map((row) => [row.id, row.locale]));
  // Lời mời trước: người vừa có đơn vừa có lời mời chỉ nhận một email.
  for (const invitation of invitations)
    if (
      !byEmail.has(invitation.emailNormalized.toLowerCase()) &&
      (!invitation.userId || !byUser.has(invitation.userId))
    )
      byEmail.set(invitation.emailNormalized.toLowerCase(), {
        email: invitation.emailNormalized,
        // Locale người nộp chọn trên đơn; lời mời trực tiếp không có locale.
        locale: asLocale(
          invitation.applicationId
            ? appLocale.get(invitation.applicationId)
            : null,
        ),
        userId: invitation.userId,
        kind: "class_completed_cancelled",
        target: { targetType: "Invitation", targetId: invitation.id },
      });
  for (const application of applications)
    if (
      !byEmail.has(application.emailNormalized.toLowerCase()) &&
      (!application.userId || !byUser.has(application.userId))
    )
      byEmail.set(application.emailNormalized.toLowerCase(), {
        email: application.emailNormalized,
        locale: asLocale(application.locale),
        userId: application.userId,
        kind: "class_completed_cancelled",
        target: { targetType: "Application", targetId: application.id },
      });
  return { className: classroom.name, recipients: [...byEmail.values()] };
}

const completedCopy: Record<
  Locale,
  { subject: (name: string) => string; body: (name: string) => string }
> = {
  vi: {
    subject: (name) => `Lớp ${name} đã kết thúc`,
    body: (name) =>
      `Lớp ${name} đã kết thúc nên lời mời hoặc đơn đăng ký của bạn cho lớp này đã được hủy. Bạn không cần làm gì thêm.`,
  },
  en: {
    subject: (name) => `Class ${name} has ended`,
    body: (name) =>
      `Class ${name} has ended, so your invitation or application for it has been cancelled. No action is needed.`,
  },
  "zh-CN": {
    subject: (name) => `班级 ${name} 已结课`,
    body: (name) =>
      `班级 ${name} 已结课，您对该班级的邀请或报名已取消，无需进一步操作。`,
  },
};

const completedStudentCopy: typeof completedCopy = {
  vi: {
    subject: (name) => `Lớp ${name} đã kết thúc`,
    body: (name) =>
      `Lớp ${name} đã kết thúc. Bạn vẫn có thể xem thông tin lớp trong Lớp của tôi.`,
  },
  en: {
    subject: (name) => `Class ${name} has ended`,
    body: (name) =>
      `Class ${name} has ended. You can still view the class in My classes.`,
  },
  "zh-CN": {
    subject: (name) => `班级 ${name} 已结课`,
    body: (name) => `班级 ${name} 已结课。您仍可在“我的班级”中查看班级信息。`,
  },
};

/** Email (một thư mỗi người, theo locale người nhận) cho `m02.class.completed`. */
export async function m02ClassCompletedEmails(
  event: OutboxLike,
): Promise<M02Email[]> {
  if (event.type !== M02_EVENTS.classCompleted) return [];
  const payload = (event.payload ?? {}) as Record<string, unknown>;
  const workspaceId = text(payload.workspaceId);
  const classId = text(payload.classId);
  const version = Number(payload.version);
  if (!workspaceId || !classId || !Number.isInteger(version)) return [];
  const { audience, sent } = await system(
    workspaceId,
    `outbox:${event.id}`,
    async (tx) => ({
      audience: await completionAudience(
        tx,
        workspaceId,
        classId,
        version,
        `outbox:${event.id}`,
      ),
      sent: new Set(
        (
          await tx.emailDelivery.findMany({
            where: {
              outboxEventId: event.id,
              templateKey: event.type,
              status: "SENT",
            },
            select: { recipientHash: true },
          })
        ).map((row) => row.recipientHash),
      ),
    }),
  );
  if (!audience) return [];
  return audience.recipients
    .filter((recipient) => !sent.has(sha256(recipient.email)))
    .map((recipient) => {
      const locales = recipient.locale ? [recipient.locale] : LOCALES;
      const name = audience.className;
      const copy =
        recipient.kind === "class_completed"
          ? completedStudentCopy
          : completedCopy;
      return {
        to: recipient.email,
        subject: `QLLH · ${locales.map((l) => copy[l].subject(name)).join(" / ")}`,
        text: locales.map((l) => copy[l].body(name)).join("\n\n"),
      };
    });
}

/** Thông báo web cho người có tài khoản; dedupe `(outboxEventId, userId, kind)`. */
export async function m02ClassCompletedNotifications(event: OutboxLike) {
  if (event.type !== M02_EVENTS.classCompleted) return 0;
  const payload = (event.payload ?? {}) as Record<string, unknown>;
  const workspaceId = text(payload.workspaceId);
  const classId = text(payload.classId);
  const version = Number(payload.version);
  if (!workspaceId || !classId || !Number.isInteger(version)) return 0;
  return system(workspaceId, `outbox:${event.id}`, async (tx) => {
    const audience = await completionAudience(
      tx,
      workspaceId,
      classId,
      version,
      `outbox:${event.id}`,
    );
    const data = (audience?.recipients ?? [])
      .filter((recipient) => recipient.userId)
      .map((recipient) => ({
        userId: recipient.userId!,
        workspaceId,
        category:
          recipient.kind === "class_completed" ? "CLASSROOM" : "ADMISSION",
        kind: recipient.kind,
        ...recipient.target,
        params: { classId },
        outboxEventId: event.id,
      }));
    if (!data.length) return 0;
    const created = await tx.notification.createMany({
      data,
      skipDuplicates: true,
    });
    return created.count;
  });
}

// ---------------------------------------------------------------------------
// Job hằng ngày: nhắc đơn/danh sách chờ treo, đối soát usage
// ---------------------------------------------------------------------------

/** Ngày lịch UTC `YYYY-MM-DD` dùng trong khóa dedupe. */
export const m02DailyKey = (now: Date) => now.toISOString().slice(0, 10);

async function enqueueDigest(
  workspaceId: string,
  requestId: string,
  input: { event: string; prefix: string; date: string; count: number },
) {
  return system(workspaceId, requestId, async (tx) => {
    // Khóa dedupe theo workspace + ngày: chạy lại trong ngày không tạo thêm.
    const created = await tx.outboxEvent.createMany({
      data: [
        {
          type: input.event,
          dedupeKey: `${input.prefix}:${workspaceId}:${input.date}`,
          payload: { workspaceId, count: input.count, date: input.date },
        },
      ],
      skipDuplicates: true,
    });
    return created.count;
  });
}

function countBy(rows: { workspaceId: string }[]) {
  const counts = new Map<string, number>();
  for (const row of rows)
    counts.set(row.workspaceId, (counts.get(row.workspaceId) ?? 0) + 1);
  return counts;
}

/** ADMISSION-036: một thông báo tổng hợp/workspace/ngày cho đơn PENDING > 48 giờ. */
export async function runM02StaleApplicationReminders(now = new Date()) {
  const requestId = `m02-daily:${now.toISOString()}`;
  const cutoff = addSeconds(now, -M02_LIMITS.staleApplicationSeconds);
  const stale = await scan(requestId, (tx) =>
    tx.application.findMany({
      where: {
        status: "PENDING",
        OR: [
          { verifiedAt: { lt: cutoff } },
          { verifiedAt: null, submittedAt: { lt: cutoff } },
        ],
      },
      select: { workspaceId: true },
    }),
  );
  let created = 0;
  for (const [workspaceId, count] of countBy(stale))
    created += await enqueueDigest(workspaceId, requestId, {
      event: M02_EVENTS.applicationStaleReminder,
      prefix: "application-stale",
      date: m02DailyKey(now),
      count,
    });
  return created;
}

/** INVITATION-041: thông báo tổng hợp cho người chờ > 30 ngày. */
export async function runM02StaleWaitlistReminders(now = new Date()) {
  const requestId = `m02-daily:${now.toISOString()}`;
  const cutoff = addSeconds(now, -M02_LIMITS.staleWaitlistDays * 86400);
  // WaitlistEntry không có policy quét chung: tìm workspace qua đơn WAITLISTED.
  const waiting = await scan(requestId, (tx) =>
    tx.application.findMany({
      where: { status: "WAITLISTED" },
      select: { workspaceId: true },
      distinct: ["workspaceId"],
    }),
  );
  let created = 0;
  for (const { workspaceId } of waiting) {
    const count = await system(workspaceId, requestId, (tx) =>
      tx.waitlistEntry.count({
        where: { workspaceId, status: "WAITING", joinedAt: { lt: cutoff } },
      }),
    );
    if (count)
      created += await enqueueDigest(workspaceId, requestId, {
        event: M02_EVENTS.waitlistStaleReminder,
        prefix: "waitlist-stale",
        date: m02DailyKey(now),
        count,
      });
  }
  return created;
}

export type M02UsageDrift = {
  workspaceId: string;
  field: "studentCount" | "courseCount" | "classCount";
  recorded: number;
  actual: number;
};

/**
 * Đối soát và tự sửa bộ đếm `WorkspaceUsage` (C21; quyết định chủ dự án
 * 09/12/2026, Y1 phương án b):
 * - `studentCount` theo số người tính lại từ membership + hold;
 * - `courseCount`/`classCount` theo số khóa/lớp thật (`classroomUsageCounts`).
 *
 * Mỗi workspace một transaction: khóa theo đúng thứ tự coordinator (Workspace
 * FOR UPDATE qua `withCapacityLock`, rồi dòng WorkspaceUsage FOR UPDATE) rồi
 * mới đếm lại, nên không đè lên lệnh tạo/xóa khóa, lớp hay nhận lời đang chạy:
 * lệnh nào đã tăng/giảm bộ đếm thì đã commit trước khi ta đếm, lệnh nào chưa
 * thì sẽ tăng/giảm sau trên số đã sửa. Có lệch thì ghi số đúng, tăng `version`
 * và ghi audit `m02.usage.reconciled` (trước/sau); trả danh sách để worker log.
 *
 * Quét mọi workspace có dòng WorkspaceUsage qua policy
 * `workspace_usage_system_scan` (migration `202612100501`).
 */
export async function runM02UsageReconciliation(
  now = new Date(),
  options: { workspaceIds?: readonly string[] } = {},
) {
  const requestId = `m02-usage:${now.toISOString()}`;
  // `workspaceIds`: chỉ đối soát các workspace này (test, chạy tay); mặc định tất cả.
  const rows = await scan(requestId, (tx) =>
    tx.workspaceUsage.findMany({
      where: options.workspaceIds
        ? { workspaceId: { in: [...options.workspaceIds] } }
        : undefined,
      select: { workspaceId: true },
      orderBy: { workspaceId: "asc" },
    }),
  );
  const drifts: M02UsageDrift[] = [];
  for (const { workspaceId } of rows) {
    const fixed = await system(workspaceId, requestId, (tx) =>
      withCapacityLock(tx, { workspaceId, classIds: [] }, async (lock) => {
        const [usage] = await tx.$queryRaw<
          Array<{
            studentCount: number;
            courseCount: number;
            classCount: number;
          }>
        >`
          SELECT "studentCount", "courseCount", "classCount"
          FROM "WorkspaceUsage"
          WHERE "workspaceId" = ${workspaceId}
          FOR UPDATE`;
        if (!usage) return [];
        const persons = await workspacePersonCount(tx, workspaceId, lock.now);
        const classrooms = await classroomUsageCounts(tx, workspaceId);
        const actual = {
          studentCount: persons.count,
          courseCount: classrooms.courseCount,
          classCount: classrooms.classCount,
        };
        const found: M02UsageDrift[] = [];
        for (const field of [
          "studentCount",
          "courseCount",
          "classCount",
        ] as const)
          if (usage[field] !== actual[field])
            found.push({
              workspaceId,
              field,
              recorded: usage[field],
              actual: actual[field],
            });
        if (!found.length) return found;
        const updated = await tx.workspaceUsage.update({
          where: { workspaceId },
          data: { ...actual, version: { increment: 1 } },
          select: { version: true },
        });
        await record(tx, {
          event: M02_EVENTS.usageReconciled,
          workspaceId,
          targetType: "WorkspaceUsage",
          targetId: workspaceId,
          requestId,
          dedupeKey: `${M02_EVENTS.usageReconciled}:${workspaceId}:${updated.version}`,
          before: Object.fromEntries(found.map((d) => [d.field, d.recorded])),
          after: Object.fromEntries(found.map((d) => [d.field, d.actual])),
        });
        return found;
      }),
    );
    drifts.push(...fixed);
  }
  return { checked: rows.length, drifts };
}

/** Job `m02-daily`: nhắc tổng hợp + đối soát; worker log kết quả. */
export async function runM02DailyJobs(now = new Date()) {
  const applicationReminders = await runM02StaleApplicationReminders(now);
  const waitlistReminders = await runM02StaleWaitlistReminders(now);
  const usage = await runM02UsageReconciliation(now);
  return { applicationReminders, waitlistReminders, usage };
}
