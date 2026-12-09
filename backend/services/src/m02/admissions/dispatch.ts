/**
 * Worker M02 (thiết kế 8.9, 12): dựng email từ outbox (sinh token thô lúc gửi,
 * khớp tokenVersion — token không bao giờ nằm trong outbox), thông báo trong
 * ứng dụng và các tác vụ quét định kỳ.
 */
import { m02ContextTransaction, type Prisma } from "@qllh/database";
import { M02_LIMITS } from "@qllh/domain";
import { addSeconds } from "../../m01/shared";
import { dbNow } from "../shared/coordinator";
import { M02_EVENTS } from "../shared/events";
import { record } from "./common";
import { expireInvitationBySweeper } from "./invitations";
import { newToken } from "./security";

export type M02Email = { to: string; subject: string; text: string };

type OutboxLike = { id: string; type: string; payload: unknown };

const appUrl = () => process.env.BETTER_AUTH_URL ?? "http://localhost:3000";
const link = (path: string, token: string) =>
  `${appUrl()}${path}?token=${encodeURIComponent(token)}`;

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

/** Gắn hash token mới nếu tokenVersion còn hiệu lực; null = đã bị thay thế. */
async function materializeApplicationToken(
  tx: Prisma.TransactionClient,
  applicationId: string,
  purpose: "VERIFY" | "ACCESS",
  tokenVersion: number,
) {
  const { token, hash } = newToken();
  const now = await dbNow(tx);
  const updated = await tx.applicationToken.updateMany({
    where: {
      applicationId,
      purpose,
      tokenVersion,
      usedAt: null,
      expiresAt: { gt: now },
    },
    data: { tokenHash: hash, lastSentAt: now },
  });
  return updated.count === 1 ? token : null;
}

async function materializeInvitationToken(
  tx: Prisma.TransactionClient,
  invitationId: string,
  tokenVersion: number,
) {
  const { token, hash } = newToken();
  const now = await dbNow(tx);
  const updated = await tx.invitation.updateMany({
    where: {
      id: invitationId,
      tokenVersion,
      status: "PENDING",
      expiresAt: { gt: now },
    },
    data: {
      tokenHash: hash,
      tokenUsedAt: null,
      lastSentAt: now,
      deliveryStatus: "SENT",
    },
  });
  return updated.count === 1 ? token : null;
}

const fmtTime = (date: Date) =>
  date.toISOString().replace("T", " ").slice(0, 16) + " UTC";

/**
 * Email cho một sự kiện outbox M02. Trả null nếu sự kiện không gửi email hoặc
 * token đã bị phiên bản mới hơn thay thế (email cũ không còn ý nghĩa).
 */
export async function m02EmailForOutbox(
  event: OutboxLike,
): Promise<M02Email | null> {
  if (!event.type.startsWith("m02.")) return null;
  const payload = (event.payload ?? {}) as Record<string, unknown>;
  const workspaceId =
    typeof payload.workspaceId === "string" ? payload.workspaceId : "";
  if (!workspaceId) return null;
  const requestId = `outbox:${event.id}`;
  const tokenVersion = Number(payload.tokenVersion ?? 0);
  const applicationId =
    typeof payload.applicationId === "string" ? payload.applicationId : "";
  const invitationId =
    typeof payload.invitationId === "string" ? payload.invitationId : "";

  return system(workspaceId, requestId, async (tx) => {
    switch (event.type) {
      case M02_EVENTS.applicationVerificationRequested:
      case M02_EVENTS.applicationAccessRequested: {
        const verify =
          event.type === M02_EVENTS.applicationVerificationRequested;
        const application = await tx.application.findUnique({
          where: { id: applicationId },
          include: { classroom: { select: { name: true } } },
        });
        if (!application) return null;
        const token = await materializeApplicationToken(
          tx,
          applicationId,
          verify ? "VERIFY" : "ACCESS",
          tokenVersion,
        );
        if (!token) return null;
        return verify
          ? {
              to: application.emailNormalized,
              subject: `QLLH · Xác minh email đơn đăng ký / 验证报名邮箱 · ${application.classroom.name}`,
              text: [
                `Bấm liên kết để xác nhận đơn đăng ký lớp ${application.classroom.name} (hiệu lực 24 giờ).`,
                `请点击链接确认报名（24 小时内有效）。`,
                link("/don-dang-ky/xac-minh", token),
              ].join("\n\n"),
            }
          : {
              to: application.emailNormalized,
              subject: `QLLH · Liên kết xem đơn đăng ký / 查看报名链接 · ${application.code ?? ""}`,
              text: [
                "Liên kết dùng một lần, hiệu lực 60 phút. / 一次性链接，60 分钟内有效。",
                link("/don-dang-ky/truy-cap", token),
              ].join("\n\n"),
            };
      }
      case M02_EVENTS.applicationVerified: {
        const application = await tx.application.findUnique({
          where: { id: applicationId },
          include: { classroom: { select: { name: true } } },
        });
        if (!application || application.status === "UNVERIFIED") return null;
        const status = {
          PENDING: "đang chờ giáo viên xét / 等待老师审核",
          WAITLISTED: "đã vào danh sách chờ / 已进入候补名单",
          CANCELLED: "chưa thể tiếp nhận / 暂无法受理",
        }[application.status as "PENDING" | "WAITLISTED" | "CANCELLED"];
        if (!status) return null;
        return {
          to: application.emailNormalized,
          subject: `QLLH · Đã nhận đơn ${application.code} / 已收到报名`,
          text: `Đơn ${application.code} lớp ${application.classroom.name}: ${status}.\n\n${appUrl()}/don-dang-ky`,
        };
      }
      case M02_EVENTS.applicationRejected: {
        const application = await tx.application.findUnique({
          where: { id: applicationId },
          include: { classroom: { select: { name: true } } },
        });
        if (!application || application.status !== "REJECTED") return null;
        return {
          to: application.emailNormalized,
          subject: `QLLH · Kết quả đơn ${application.code} / 报名结果`,
          text: [
            `Đơn đăng ký lớp ${application.classroom.name} chưa được chấp nhận. / 报名未被接受。`,
            application.publicReason ?? "",
          ]
            .filter(Boolean)
            .join("\n\n"),
        };
      }
      case M02_EVENTS.invitationIssued:
      case M02_EVENTS.invitationResent:
      case M02_EVENTS.invitationReissued:
      case M02_EVENTS.invitationReminder:
      case M02_EVENTS.invitationLinkRequested: {
        const invitation = await tx.invitation.findUnique({
          where: { id: invitationId },
          include: {
            classroom: { select: { name: true } },
            workspace: { select: { name: true } },
          },
        });
        if (!invitation) return null;
        const token = await materializeInvitationToken(
          tx,
          invitationId,
          tokenVersion,
        );
        if (!token) return null;
        const reminder = event.type === M02_EVENTS.invitationReminder;
        return {
          to: invitation.emailNormalized,
          subject: reminder
            ? `QLLH · Lời mời sắp hết hạn / 邀请即将过期 · ${invitation.classroom.name}`
            : `QLLH · Lời mời vào lớp / 入班邀请 · ${invitation.classroom.name}`,
          text: [
            `${invitation.workspace.name} mời bạn vào lớp ${invitation.classroom.name}. / 邀请您加入班级。`,
            invitation.message ?? "",
            `Hạn nhận lời / 截止: ${fmtTime(invitation.expiresAt)}`,
            link("/loi-moi", token),
          ]
            .filter(Boolean)
            .join("\n\n"),
        };
      }
      case M02_EVENTS.invitationRevoked:
      case M02_EVENTS.invitationExpired: {
        if (payload.reissued) return null;
        const invitation = await tx.invitation.findUnique({
          where: { id: invitationId },
          include: { classroom: { select: { name: true } } },
        });
        if (!invitation) return null;
        const expired = event.type === M02_EVENTS.invitationExpired;
        return {
          to: invitation.emailNormalized,
          subject: expired
            ? `QLLH · Lời mời đã hết hạn / 邀请已过期 · ${invitation.classroom.name}`
            : `QLLH · Lời mời đã bị thu hồi / 邀请已撤回 · ${invitation.classroom.name}`,
          text: expired
            ? "Lời mời đã hết hạn và chỗ giữ đã được trả. / 邀请已过期，名额已释放。"
            : "Giáo viên đã thu hồi lời mời. / 老师已撤回邀请。",
        };
      }
      case M02_EVENTS.invitationAccepted: {
        const invitation = await tx.invitation.findUnique({
          where: { id: invitationId },
          include: { classroom: { select: { name: true } } },
        });
        if (!invitation) return null;
        return {
          to: invitation.emailNormalized,
          subject: `QLLH · Đã vào lớp / 已入班 · ${invitation.classroom.name}`,
          text: `Bạn đã vào lớp ${invitation.classroom.name}. / 您已加入班级。\n\n${appUrl()}/hocvien/lop-hoc`,
        };
      }
      case M02_EVENTS.waitlistSeatAvailable: {
        const workspace = await tx.workspace.findUnique({
          where: { id: workspaceId },
          select: { owner: { select: { email: true } } },
        });
        const classroom = await tx.classroom.findUnique({
          where: { id: String(payload.classId ?? "") },
          select: { name: true },
        });
        if (!workspace || !classroom) return null;
        return {
          to: workspace.owner.email,
          subject: `QLLH · Lớp có chỗ trống / 班级有空位 · ${classroom.name}`,
          text: `Lớp ${classroom.name} vừa có chỗ trống và đang có người chờ. / 有空位且有候补学员。\n\n${appUrl()}/giaovien/tuyen-sinh`,
        };
      }
      default:
        return null;
    }
  });
}

/** Thông báo trong ứng dụng cho giáo viên (đơn mới, lời mời được nhận/từ chối). */
export async function m02NotificationsForOutbox(event: OutboxLike) {
  const kinds: Record<string, string> = {
    [M02_EVENTS.applicationVerified]: "application_new",
    [M02_EVENTS.invitationAccepted]: "invitation_accepted",
    [M02_EVENTS.invitationDeclined]: "invitation_declined",
    [M02_EVENTS.invitationExpired]: "invitation_expired",
    [M02_EVENTS.waitlistSeatAvailable]: "waitlist_seat_available",
  };
  const kind = kinds[event.type];
  const payload = (event.payload ?? {}) as Record<string, unknown>;
  const workspaceId =
    typeof payload.workspaceId === "string" ? payload.workspaceId : "";
  if (!kind || !workspaceId) return 0;
  if (
    event.type === M02_EVENTS.applicationVerified &&
    payload.status === "CANCELLED"
  )
    return 0;
  return system(workspaceId, `outbox:${event.id}`, async (tx) => {
    const workspace = await tx.workspace.findUnique({
      where: { id: workspaceId },
      select: { ownerId: true },
    });
    if (!workspace) return 0;
    const target =
      typeof payload.applicationId === "string"
        ? { targetType: "Application", targetId: payload.applicationId }
        : typeof payload.invitationId === "string"
          ? { targetType: "Invitation", targetId: payload.invitationId }
          : {
              targetType: "Classroom",
              targetId: String(payload.classId ?? ""),
            };
    const created = await tx.notification.createMany({
      data: [
        {
          userId: workspace.ownerId,
          workspaceId,
          category: "ADMISSION",
          kind,
          ...target,
          params: {
            classId:
              typeof payload.classId === "string" ? payload.classId : null,
          },
          outboxEventId: event.id,
        },
      ],
      skipDuplicates: true,
    });
    return created.count;
  });
}

// ---------------------------------------------------------------------------
// Quét định kỳ (mỗi phút): hết hạn, nhắc hạn, dọn đơn chưa xác minh
// ---------------------------------------------------------------------------

function scan<T>(
  requestId: string,
  work: (tx: Prisma.TransactionClient) => Promise<T>,
) {
  return m02ContextTransaction(
    { role: "SYSTEM", workspaceId: "", requestId },
    work,
  );
}

export async function runM02AdmissionSweep(now = new Date()) {
  const requestId = `m02-sweep:${now.toISOString()}`;
  const result = { expired: 0, reminded: 0, purged: 0 };

  const stale = await scan(requestId, (tx) =>
    tx.invitation.findMany({
      where: { status: "PENDING", expiresAt: { lte: now } },
      select: { id: true, workspaceId: true, classId: true },
      take: 200,
    }),
  );
  for (const invitation of stale)
    if (await expireInvitationBySweeper(invitation, requestId))
      result.expired += 1;

  // Nhắc một lần khi còn ≤12 giờ: xoay token để email nhắc có liên kết mới.
  const due = await scan(requestId, (tx) =>
    tx.invitation.findMany({
      where: {
        status: "PENDING",
        expiresAt: {
          gt: now,
          lte: addSeconds(now, M02_LIMITS.reminderBeforeSeconds),
        },
      },
      select: { id: true, workspaceId: true },
      take: 200,
    }),
  );
  for (const invitation of due)
    result.reminded += await system(
      invitation.workspaceId,
      requestId,
      async (tx) => {
        const sent = await tx.outboxEvent.findFirst({
          where: {
            dedupeKey: {
              startsWith: `${M02_EVENTS.invitationReminder}:${invitation.id}`,
            },
          },
          select: { id: true },
        });
        if (sent) return 0;
        const updated = await tx.invitation.update({
          where: { id: invitation.id },
          data: {
            tokenVersion: { increment: 1 },
            tokenHash: null,
            deliveryStatus: "QUEUED",
          },
        });
        await record(tx, {
          event: M02_EVENTS.invitationReminder,
          workspaceId: invitation.workspaceId,
          targetType: "Invitation",
          targetId: invitation.id,
          requestId,
          dedupeKey: `${M02_EVENTS.invitationReminder}:${invitation.id}:v${updated.tokenVersion}`,
          payload: {
            invitationId: invitation.id,
            tokenVersion: updated.tokenVersion,
          },
        });
        return 1;
      },
    );

  // Đơn chưa xác minh quá 7 ngày: xóa hẳn (dữ liệu chưa được chủ email xác nhận).
  const cutoff = addSeconds(now, -M02_LIMITS.unverifiedRetentionDays * 86400);
  const unverified = await scan(requestId, (tx) =>
    tx.application.findMany({
      where: { status: "UNVERIFIED", submittedAt: { lt: cutoff } },
      select: { id: true, workspaceId: true },
      take: 500,
    }),
  );
  for (const application of unverified)
    result.purged += await system(
      application.workspaceId,
      requestId,
      async (tx) => {
        // Revision xóa theo FK cascade; ConsentRecord (append-only) giữ lại, chỉ còn id đơn.
        await tx.applicationToken.deleteMany({
          where: { applicationId: application.id },
        });
        const deleted = await tx.application.deleteMany({
          where: { id: application.id, status: "UNVERIFIED" },
        });
        return deleted.count;
      },
    );
  return result;
}
