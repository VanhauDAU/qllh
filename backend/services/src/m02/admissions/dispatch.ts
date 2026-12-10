/**
 * Worker M02 (thiết kế 8.9, 12): dựng email từ outbox, thông báo trong ứng
 * dụng và các tác vụ quét định kỳ.
 *
 * Token một lần (cùng quy tắc F-01 của M01): mã thô là HMAC tất định của
 * (loại, id, tokenVersion); database chỉ giữ hash. Outbox và job email chỉ
 * mang tham chiếu `tokenRef`; mã thô chỉ được dựng trong job email lúc gửi
 * (`m02TokenLink`). Phiên bản mới (gửi lại, nhắc) làm link cũ vô hiệu.
 */
import { createHmac } from "node:crypto";
import { m02ContextTransaction, type Prisma } from "@qllh/database";
import { M02_LIMITS } from "@qllh/domain";
import { addSeconds } from "../../m01/shared";
import { dbNow } from "../shared/coordinator";
import { M02_EVENTS } from "../shared/events";
import { record } from "./common";
import { expireInvitationBySweeper } from "./invitations";
import {
  m02ClassCompletedEmails,
  m02ClassCompletedNotifications,
} from "./jobs";
import { purgeExpiredStudentCredentials } from "./provisioning";
import { hashToken } from "./security";

export type M02Email = {
  to: string;
  subject: string;
  text: string;
  /** Có khi email chứa link một lần; job email thay `M02_LINK` bằng link thật. */
  tokenRef?: { subjectId: string; version: number };
  /**
   * Email chứa mật khẩu tạm (ADR 0009): job chỉ mang tham chiếu, worker giải
   * mã lúc gửi và thay `M02_SECRET`; bản ghi hết hiệu lực thì không gửi.
   */
  secretRef?: { workspaceId: string; issueId: string };
};

/** Chỗ đặt link trong nội dung email; job email thay bằng `m02TokenLink`. */
export const M02_LINK = "{{m02-link}}";
/** Chỗ đặt mật khẩu tạm; chỉ job email thay bằng giá trị thật lúc gửi. */
export const M02_SECRET = "{{m02-secret}}";

const appUrl = () => process.env.BETTER_AUTH_URL ?? "http://localhost:3000";
const link = (path: string, token: string) =>
  `${appUrl()}${path}?token=${encodeURIComponent(token)}`;

type TokenKind = "APP_VERIFY" | "APP_ACCESS" | "INVITATION";

const TOKEN_PATH: Record<TokenKind, string> = {
  APP_VERIFY: "/don-dang-ky/xac-minh",
  APP_ACCESS: "/don-dang-ky/truy-cap",
  INVITATION: "/loi-moi",
};

const TOKEN_KIND_BY_EVENT: Record<string, TokenKind> = {
  [M02_EVENTS.applicationVerificationRequested]: "APP_VERIFY",
  [M02_EVENTS.applicationAccessRequested]: "APP_ACCESS",
  [M02_EVENTS.invitationIssued]: "INVITATION",
  [M02_EVENTS.invitationResent]: "INVITATION",
  [M02_EVENTS.invitationReissued]: "INVITATION",
  [M02_EVENTS.invitationReminder]: "INVITATION",
  [M02_EVENTS.invitationLinkRequested]: "INVITATION",
};

/** Mã thô tất định; chỉ hash của nó nằm trong database. */
function m02Token(kind: TokenKind, subjectId: string, version: number) {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret || secret.length < 32)
    throw new Error("BETTER_AUTH_SECRET is required to derive M02 tokens");
  return createHmac("sha256", secret)
    .update(`qllh:m02-token:v1:${kind}:${subjectId}:${version}`)
    .digest("base64url");
}

/** Link một lần cho job email; null nếu sự kiện không có link. */
export function m02TokenLink(
  eventType: string,
  subjectId: string,
  version: number,
) {
  const kind = TOKEN_KIND_BY_EVENT[eventType];
  if (!kind) return null;
  return link(TOKEN_PATH[kind], m02Token(kind, subjectId, version));
}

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

/** Gắn hash token nếu tokenVersion còn hiệu lực; false = đã bị thay thế. */
async function materializeApplicationToken(
  tx: Prisma.TransactionClient,
  applicationId: string,
  purpose: "VERIFY" | "ACCESS",
  tokenVersion: number,
) {
  const hash = hashToken(
    m02Token(
      purpose === "VERIFY" ? "APP_VERIFY" : "APP_ACCESS",
      applicationId,
      tokenVersion,
    ),
  );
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
  return updated.count === 1;
}

async function materializeInvitationToken(
  tx: Prisma.TransactionClient,
  invitationId: string,
  tokenVersion: number,
) {
  const hash = hashToken(m02Token("INVITATION", invitationId, tokenVersion));
  const now = await dbNow(tx);
  const updated = await tx.invitation.updateMany({
    where: {
      id: invitationId,
      tokenVersion,
      status: "PENDING",
      expiresAt: { gt: now },
      // Mã tất định: link đã dùng ở phiên bản này không được sống lại khi phát lại.
      OR: [
        { tokenUsedAt: null },
        { tokenHash: null },
        { tokenHash: { not: hash } },
      ],
    },
    data: {
      tokenHash: hash,
      tokenUsedAt: null,
      lastSentAt: now,
      deliveryStatus: "SENT",
    },
  });
  return updated.count === 1;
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
        const ready = await materializeApplicationToken(
          tx,
          applicationId,
          verify ? "VERIFY" : "ACCESS",
          tokenVersion,
        );
        if (!ready) return null;
        const tokenRef = { subjectId: applicationId, version: tokenVersion };
        return verify
          ? {
              to: application.emailNormalized,
              subject: `QLLH · Xác minh email đơn đăng ký / 验证报名邮箱 · ${application.classroom.name}`,
              text: [
                `Bấm liên kết để xác nhận đơn đăng ký lớp ${application.classroom.name} (hiệu lực 24 giờ).`,
                `请点击链接确认报名（24 小时内有效）。`,
                M02_LINK,
              ].join("\n\n"),
              tokenRef,
            }
          : {
              to: application.emailNormalized,
              subject: `QLLH · Liên kết xem đơn đăng ký / 查看报名链接 · ${application.code ?? ""}`,
              text: [
                "Liên kết dùng một lần, hiệu lực 60 phút. / 一次性链接，60 分钟内有效。",
                M02_LINK,
              ].join("\n\n"),
              tokenRef,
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
        const ready = await materializeInvitationToken(
          tx,
          invitationId,
          tokenVersion,
        );
        if (!ready) return null;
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
            M02_LINK,
          ]
            .filter(Boolean)
            .join("\n\n"),
          tokenRef: { subjectId: invitationId, version: tokenVersion },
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
      case M02_EVENTS.studentCredentialIssued: {
        const issueId =
          typeof payload.issueId === "string" ? payload.issueId : "";
        const issue = await tx.studentCredentialIssue.findUnique({
          where: { id: issueId },
          include: {
            user: { select: { email: true } },
            classroom: { select: { name: true } },
            workspace: { select: { name: true } },
          },
        });
        if (!issue || !issue.emailRequested || !issue.passwordCipher)
          return null;
        const className = issue.classroom?.name ?? issue.workspace.name;
        return {
          to: issue.user.email,
          subject: `QLLH · Tài khoản học của bạn / 您的学习账号 · ${className}`,
          text: [
            `${issue.workspace.name} đã tạo tài khoản học cho bạn và thêm bạn vào lớp ${className}. / 已为您创建学习账号并加入班级。`,
            `Email đăng nhập / 登录邮箱: ${issue.user.email}`,
            `Mật khẩu tạm / 临时密码: ${M02_SECRET}`,
            `Đăng nhập / 登录: ${appUrl()}/login`,
            `Mật khẩu tạm dùng được tới / 临时密码有效期至: ${fmtTime(issue.expiresAt)}. Lần đăng nhập đầu tiên bạn sẽ phải đổi mật khẩu. / 首次登录时需修改密码。`,
          ].join("\n\n"),
          secretRef: { workspaceId, issueId },
        };
      }
      case M02_EVENTS.invitationAccepted: {
        const invitation = await tx.invitation.findUnique({
          where: { id: invitationId },
          include: { classroom: { select: { name: true } } },
        });
        if (!invitation) return null;
        // Tài khoản vừa được giáo viên cấp: email thông tin đăng nhập đã báo vào lớp.
        const issued = await tx.studentCredentialIssue.findFirst({
          where: { invitationId },
          select: { id: true },
        });
        if (issued) return null;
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

/**
 * Mọi email của một sự kiện M02. Phần lớn sự kiện có tối đa một người nhận;
 * kết thúc lớp gửi một thư cho mỗi người bị hủy lời mời/đơn.
 */
export async function m02EmailsForOutbox(
  event: OutboxLike,
): Promise<M02Email[]> {
  if (event.type === M02_EVENTS.classCompleted)
    return m02ClassCompletedEmails(event);
  const email = await m02EmailForOutbox(event);
  return email ? [email] : [];
}

/** Thông báo tổng hợp hằng ngày gắn với cả workspace (mở ra trang tương ứng). */
const DIGEST_KINDS: Record<string, string> = {
  [M02_EVENTS.applicationStaleReminder]: "application_stale",
  [M02_EVENTS.waitlistStaleReminder]: "waitlist_stale",
};

/** Thông báo trong ứng dụng (đơn mới, lời mời được nhận/từ chối, nhắc, kết thúc lớp). */
export async function m02NotificationsForOutbox(event: OutboxLike) {
  if (event.type === M02_EVENTS.classCompleted)
    return m02ClassCompletedNotifications(event);
  const kinds: Record<string, string> = {
    ...DIGEST_KINDS,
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
  // Giáo viên tự thêm học viên vào lớp: không báo lại cho chính giáo viên.
  if (event.type === M02_EVENTS.invitationAccepted && payload.addedByTeacher)
    return 0;
  return system(workspaceId, `outbox:${event.id}`, async (tx) => {
    const workspace = await tx.workspace.findUnique({
      where: { id: workspaceId },
      select: { ownerId: true },
    });
    if (!workspace) return 0;
    const target = DIGEST_KINDS[event.type]
      ? { targetType: "Workspace", targetId: workspaceId }
      : typeof payload.applicationId === "string"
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
            ...(DIGEST_KINDS[event.type]
              ? { count: Number(payload.count ?? 0) }
              : {}),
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
  const result = { expired: 0, reminded: 0, purged: 0, credentials: 0 };
  result.credentials = await purgeExpiredStudentCredentials();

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
