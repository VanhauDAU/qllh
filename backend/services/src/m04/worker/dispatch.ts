/**
 * Thông báo web + email cho sự kiện outbox M04 (thiết kế 12.6, N22).
 *
 * | Sự kiện                                   | Web                    | Email   |
 * | ----------------------------------------- | ---------------------- | ------- |
 * | Chia sẻ tài liệu (gộp lớp + lần thao tác) | Học viên đọc được      | Không   |
 * | Gửi / gửi lại nhận xét buổi (ADR 0013)    | Học viên được nhận xét | Có (*)  |
 * | Tệp bị từ chối / xử lý lỗi                | Người tải lên          | Không   |
 * | Quota 80/90/100%                          | Giáo viên              | 90/100% |
 *
 * (*) Email nhận xét không thiết yếu: chỉ gửi khi `EMAIL_POLICY=all` (Q05).
 *
 * Mọi người nhận và trạng thái đọc lại lúc gửi (recheck): chia sẻ đã thu hồi,
 * nhận xét đã ẩn (buổi hủy), workspace bị khóa thì không báo. Thông báo chỉ là con trỏ
 * (NOTIFY-005), không chứa tên tệp nội bộ, ghi chú hay URL ký.
 */
import type { Prisma } from "@qllh/database";
import { M04_EVENTS } from "../shared/events";
import { dbNow, workspaceIsActive } from "../shared/context";
import { readUsage, usedPercent } from "../storage/quota";
import {
  appUrl,
  classStudents,
  payloadOf,
  str,
  strings,
  system,
  type M03Email,
  type OutboxLike,
} from "../../m03/worker/common";

type Tx = Prisma.TransactionClient;
export type M04Email = M03Email;

/** Chia sẻ coi là "hẹn bắt đầu" khi giờ bắt đầu sau lúc tạo hơn 1 phút. */
export const SCHEDULED_SHARE_GRACE_MS = 60_000;

/** Mã từ chối do lỗi kỹ thuật (đã thử lại đủ lần), khác với tệp không hợp lệ. */
const TECHNICAL_REJECTIONS = new Set(["PROCESSING_FAILED"]);

/** Loại thông báo M04 — chuỗi giao diện `m04Notify_{kind}`. */
export const M04_NOTIFICATION_KINDS = [
  "document_shared",
  "lesson_feedback_sent",
  "lesson_feedback_updated",
  "object_rejected",
  "object_failed",
  "quota_80",
  "quota_90",
  "quota_100",
] as const;
export type M04NotificationKind = (typeof M04_NOTIFICATION_KINDS)[number];

/** Ghi thông báo web (bỏ qua trùng theo outboxEventId + userId + kind). */
async function notify(
  tx: Tx,
  input: {
    eventId: string;
    workspaceId: string;
    category: "DOCUMENT" | "FEEDBACK" | "STORAGE";
    kind: M04NotificationKind;
    targetType: "Classroom" | "Membership" | "MediaAsset" | "WorkspaceStorage";
    targetId: string;
    userIds: readonly string[];
    params: Record<string, unknown>;
  },
) {
  if (!input.userIds.length || !input.targetId) return 0;
  const created = await tx.notification.createMany({
    data: input.userIds.map((userId) => ({
      userId,
      workspaceId: input.workspaceId,
      category: input.category,
      kind: input.kind,
      targetType: input.targetType,
      targetId: input.targetId,
      params: input.params as Prisma.InputJsonObject,
      outboxEventId: input.eventId,
    })),
    skipDuplicates: true,
  });
  return created.count;
}

/** Học viên còn đọc được nội dung lớp (LIVE: ACTIVE/PAUSED, tài khoản hoạt động). */
async function liveStudents(tx: Tx, workspaceId: string, classId: string) {
  if (!(await workspaceIsActive(tx, workspaceId))) return [];
  return classStudents(tx, workspaceId, classId, ["ACTIVE", "PAUSED"]);
}

/**
 * Chủ workspace. `requireActive` cho email (chỉ gửi tài khoản đang hoạt động);
 * thông báo web vẫn ghi khi tài khoản đang khóa để thấy lại khi vào.
 */
async function owner(tx: Tx, workspaceId: string, requireActive = false) {
  const row = await tx.workspace.findUnique({
    where: { id: workspaceId },
    select: { owner: { select: { id: true, email: true, status: true } } },
  });
  const user = row?.owner;
  if (!user || user.status === "DELETED" || user.status === "DELETION_PENDING")
    return null;
  if (requireActive && user.status !== "ACTIVE") return null;
  return { userId: user.id, email: user.email };
}

// ---------------------------------------------------------------------------
// Chia sẻ tài liệu
// ---------------------------------------------------------------------------

/**
 * Chia sẻ của sự kiện mà học viên đọc được NGAY (chưa thu hồi, chưa hết hạn,
 * đã tới giờ). Chia sẻ hẹn bắt đầu báo riêng lúc tới giờ (`emitShareStarts`),
 * nên lượt đầu bỏ qua chúng để không báo hai lần.
 */
async function readableShares(
  tx: Tx,
  workspaceId: string,
  classId: string,
  shareIds: string[],
  startsOnly: boolean,
) {
  if (!shareIds.length) return [];
  const now = await dbNow(tx);
  const rows = await tx.documentShare.findMany({
    where: {
      workspaceId,
      classId,
      id: { in: shareIds },
      revokedAt: null,
      startsAt: { lte: now },
      OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
    },
    select: { id: true, startsAt: true, createdAt: true },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  return rows.filter((row) => {
    const scheduled =
      row.startsAt.getTime() - row.createdAt.getTime() >
      SCHEDULED_SHARE_GRACE_MS;
    return startsOnly ? scheduled : !scheduled;
  });
}

async function documentSharedNotifications(
  event: OutboxLike,
  workspaceId: string,
  requestId: string,
) {
  const payload = payloadOf(event);
  const classId = str(payload.classId);
  const actionId = str(payload.actionId);
  if (!classId) return 0;
  return system(workspaceId, requestId, async (tx) => {
    const shares = await readableShares(
      tx,
      workspaceId,
      classId,
      strings(payload.shareIds),
      actionId.startsWith("start:"),
    );
    if (!shares.length) return 0;
    const students = await liveStudents(tx, workspaceId, classId);
    return notify(tx, {
      eventId: event.id,
      workspaceId,
      category: "DOCUMENT",
      kind: "document_shared",
      targetType: "Classroom",
      targetId: classId,
      userIds: students.map((row) => row.userId),
      params: { classId, count: shares.length },
    });
  });
}

// ---------------------------------------------------------------------------
// Nhận xét theo buổi (ADR 0013)
// ---------------------------------------------------------------------------

/**
 * Nhận xét đã gửi của sự kiện mà học viên vẫn đọc được: bản đã gửi chưa ẩn,
 * buổi không bị hủy, membership còn xem được kết quả, tài khoản hoạt động.
 */
async function sentFeedback(tx: Tx, workspaceId: string, event: OutboxLike) {
  const payload = payloadOf(event);
  const ids = strings(payload.feedbackIds);
  if (!ids.length || !(await workspaceIsActive(tx, workspaceId))) return [];
  const rows = await tx.lessonFeedback.findMany({
    where: {
      workspaceId,
      id: { in: ids },
      sentAt: { not: null },
      hiddenAt: null,
      lesson: { status: { in: ["SCHEDULED", "COMPLETED"] } },
      membership: { status: { in: ["ACTIVE", "PAUSED", "COMPLETED"] } },
    },
    select: {
      id: true,
      lessonId: true,
      membershipId: true,
      sentRating: true,
      sentMessage: true,
      lesson: {
        select: {
          code: true,
          classId: true,
          classroom: { select: { name: true } },
        },
      },
      membership: {
        select: {
          student: {
            select: {
              user: { select: { id: true, email: true, status: true } },
            },
          },
        },
      },
    },
  });
  return rows.filter((row) => row.membership.student.user?.status === "ACTIVE");
}

async function feedbackNotifications(
  event: OutboxLike,
  workspaceId: string,
  requestId: string,
) {
  const kind =
    event.type === M04_EVENTS.feedbackUpdated
      ? "lesson_feedback_updated"
      : "lesson_feedback_sent";
  return system(workspaceId, requestId, async (tx) => {
    let created = 0;
    for (const row of await sentFeedback(tx, workspaceId, event))
      created += await notify(tx, {
        eventId: event.id,
        workspaceId,
        category: "FEEDBACK",
        kind,
        targetType: "Membership",
        targetId: row.membershipId,
        userIds: [row.membership.student.user!.id],
        params: {
          classId: row.lesson.classId,
          lessonId: row.lessonId,
          code: row.lesson.code,
          className: row.lesson.classroom.name,
        },
      });
    return created;
  });
}

const RATING_TEXT: Record<string, { vi: string; zh: string }> = {
  NEEDS_EFFORT: { vi: "Cần cố gắng", zh: "需要努力" },
  OK: { vi: "Ổn", zh: "还不错" },
  GREAT: { vi: "Rất tốt", zh: "很好" },
  EXCELLENT: { vi: "Xuất sắc", zh: "优秀" },
};

/** Email nhận xét: không thiết yếu (Q05), chỉ gửi khi `EMAIL_POLICY=all`. */
async function feedbackEmails(
  event: OutboxLike,
  workspaceId: string,
  requestId: string,
): Promise<M04Email[]> {
  const updated = event.type === M04_EVENTS.feedbackUpdated;
  return system(workspaceId, requestId, async (tx) => {
    const rows = await sentFeedback(tx, workspaceId, event);
    return rows.map((row) => {
      const user = row.membership.student.user!;
      const rating = RATING_TEXT[row.sentRating ?? ""] ?? { vi: "", zh: "" };
      const link = `${appUrl()}/hocvien/lop-hoc/${encodeURIComponent(row.membershipId)}?tab=nhan-xet&buoi=${encodeURIComponent(row.lessonId)}`;
      return {
        to: user.email,
        subject: updated
          ? `QLLH · Nhận xét buổi ${row.lesson.code} đã được cập nhật / 课次 ${row.lesson.code} 的评语已更新`
          : `QLLH · Nhận xét buổi ${row.lesson.code} / 课次 ${row.lesson.code} 的评语`,
        text: [
          `${updated ? "Giáo viên đã cập nhật nhận xét" : "Giáo viên đã gửi nhận xét"} buổi ${row.lesson.code} lớp ${row.lesson.classroom.name}. Đánh giá: ${rating.vi}.`,
          `${updated ? "老师更新了" : "老师发送了"}班级 ${row.lesson.classroom.name} 课次 ${row.lesson.code} 的评语。评价：${rating.zh}。`,
          row.sentMessage?.trim() ? row.sentMessage.trim() : null,
          "Xem nhận xét / 查看评语:",
          link,
        ]
          .filter(Boolean)
          .join("\n\n"),
      };
    });
  });
}

// ---------------------------------------------------------------------------
// Lưu trữ
// ---------------------------------------------------------------------------

async function objectRejectedNotifications(
  event: OutboxLike,
  workspaceId: string,
  requestId: string,
) {
  const payload = payloadOf(event);
  const assetId = str(payload.assetId);
  const uploaderId = str(payload.uploaderId);
  if (!assetId || !uploaderId) return 0;
  return system(workspaceId, requestId, async (tx) => {
    const asset = await tx.mediaAsset.findFirst({
      where: { id: assetId, workspaceId },
      select: { status: true, rejectionCode: true },
    });
    if (!asset || asset.status !== "REJECTED") return 0;
    const teacher = await owner(tx, workspaceId);
    // Chỉ người tải lên (giáo viên chủ workspace) nhận; không gửi người lạ.
    if (!teacher || teacher.userId !== uploaderId) return 0;
    return notify(tx, {
      eventId: event.id,
      workspaceId,
      category: "STORAGE",
      kind: TECHNICAL_REJECTIONS.has(asset.rejectionCode ?? "")
        ? "object_failed"
        : "object_rejected",
      targetType: "MediaAsset",
      targetId: assetId,
      userIds: [uploaderId],
      params: {},
    });
  });
}

const QUOTA_KIND = {
  80: "quota_80",
  90: "quota_90",
  100: "quota_100",
} as const;

function quotaThreshold(payload: Record<string, unknown>) {
  const value = Number(payload.threshold);
  return value === 80 || value === 90 || value === 100 ? value : null;
}

/** Ngưỡng còn đúng lúc gửi (giáo viên đã dọn bớt thì không báo cũ). */
async function quotaContext(tx: Tx, workspaceId: string, threshold: number) {
  const usage = await readUsage(tx, workspaceId);
  if (!usage) return null;
  const percent = usedPercent(usage.readyBytes, usage.limitBytes);
  return percent >= threshold ? { usage, percent } : null;
}

async function quotaNotifications(
  event: OutboxLike,
  workspaceId: string,
  requestId: string,
) {
  const threshold = quotaThreshold(payloadOf(event));
  if (!threshold) return 0;
  return system(workspaceId, requestId, async (tx) => {
    if (!(await quotaContext(tx, workspaceId, threshold))) return 0;
    const teacher = await owner(tx, workspaceId);
    if (!teacher) return 0;
    return notify(tx, {
      eventId: event.id,
      workspaceId,
      category: "STORAGE",
      kind: QUOTA_KIND[threshold],
      targetType: "WorkspaceStorage",
      targetId: workspaceId,
      userIds: [teacher.userId],
      params: { count: threshold },
    });
  });
}

/** Dung lượng thập phân như giao diện (STORAGE-012). */
export function formatStorageBytes(value: bigint) {
  const bytes = Number(value);
  const units: Array<[number, string]> = [
    [1000 ** 3, "GB"],
    [1000 ** 2, "MB"],
    [1000, "KB"],
  ];
  for (const [size, unit] of units)
    if (bytes >= size)
      return `${(Math.floor((bytes / size) * 10) / 10).toLocaleString("vi-VN")} ${unit}`;
  return `${bytes} B`;
}

async function quotaEmails(
  event: OutboxLike,
  workspaceId: string,
  requestId: string,
): Promise<M04Email[]> {
  const threshold = quotaThreshold(payloadOf(event));
  // N22: email chỉ ở 90% và 100%.
  if (threshold !== 90 && threshold !== 100) return [];
  return system(workspaceId, requestId, async (tx) => {
    const context = await quotaContext(tx, workspaceId, threshold);
    if (!context) return [];
    const teacher = await owner(tx, workspaceId, true);
    if (!teacher) return [];
    const used = formatStorageBytes(context.usage.readyBytes);
    const limit = formatStorageBytes(context.usage.limitBytes);
    const link = `${appUrl()}/giaovien/tai-lieu`;
    const full = threshold === 100;
    return [
      {
        to: teacher.email,
        subject: full
          ? "QLLH · Kho tài liệu đã đầy / 资料库空间已满"
          : "QLLH · Kho tài liệu sắp đầy / 资料库空间即将用完",
        text: [
          full
            ? `Kho tài liệu của bạn đã dùng hết dung lượng (${used} / ${limit}). Bạn chưa tải lên được tệp mới cho tới khi xóa bớt tệp hoặc được nâng giới hạn. Bạn vẫn xem, tải xuống, chia sẻ tài liệu cũ và thêm liên kết được.`
            : `Kho tài liệu của bạn đã dùng ${context.percent}% dung lượng (${used} / ${limit}). Khi đầy, bạn sẽ không tải lên được tệp mới.`,
          full
            ? `您的资料库空间已满（${used} / ${limit}）。删除部分文件或提高上限之前无法上传新文件，仍可查看、下载、共享已有资料和添加链接。`
            : `您的资料库已使用 ${context.percent}% 空间（${used} / ${limit}）。空间用完后将无法上传新文件。`,
          "Xem tệp lớn nhất và dọn thùng rác / 查看最大的文件并清理回收站:",
          link,
        ].join("\n\n"),
      },
    ];
  });
}

// ---------------------------------------------------------------------------
// Điểm vào cho worker
// ---------------------------------------------------------------------------

/** Thông báo web của một sự kiện M04; trả số thông báo đã tạo. */
export async function m04NotificationsForOutbox(
  event: OutboxLike,
): Promise<number> {
  if (!event.type.startsWith("m04.")) return 0;
  const workspaceId = str(payloadOf(event).workspaceId);
  if (!workspaceId) return 0;
  const requestId = `outbox:${event.id}`;
  switch (event.type) {
    case M04_EVENTS.documentShared:
      return documentSharedNotifications(event, workspaceId, requestId);
    case M04_EVENTS.feedbackSent:
    case M04_EVENTS.feedbackUpdated:
      return feedbackNotifications(event, workspaceId, requestId);
    case M04_EVENTS.objectRejected:
      return objectRejectedNotifications(event, workspaceId, requestId);
    case M04_EVENTS.quotaThreshold:
      return quotaNotifications(event, workspaceId, requestId);
    default:
      return 0;
  }
}

/** Email của một sự kiện M04: cảnh báo quota 90/100% (N22) và nhận xét (khi `EMAIL_POLICY=all`). */
export async function m04EmailsForOutbox(
  event: OutboxLike,
): Promise<M04Email[]> {
  const workspaceId = str(payloadOf(event).workspaceId);
  if (!workspaceId) return [];
  const requestId = `outbox:${event.id}`;
  if (event.type === M04_EVENTS.quotaThreshold)
    return quotaEmails(event, workspaceId, requestId);
  if (
    event.type === M04_EVENTS.feedbackSent ||
    event.type === M04_EVENTS.feedbackUpdated
  )
    return feedbackEmails(event, workspaceId, requestId);
  return [];
}
