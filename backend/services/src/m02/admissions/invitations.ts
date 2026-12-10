/**
 * Lời mời và giữ chỗ (thiết kế 8.5, 8.8; ADR 0004). Mọi thao tác chạm hold
 * chạy trong withCapacityLock; lời mời PENDING quá hạn được coi là hết hạn
 * ngay dưới khóa (expireStale) kể cả khi sweeper chưa chạy (AT-012).
 */
import { m02ContextTransaction, type Prisma } from "@qllh/database";
import {
  DomainError,
  invitationIssueSchema,
  invitationListQuerySchema,
  invitationReissueSchema,
  invitationRevokeSchema,
  isInvitationLive,
  M02_LIMITS,
  type BulkOutcome,
  resolveFeeChoice,
  sameFeePolicy,
  type FeeChoice,
  type FeePolicy,
  type FeeUnit,
  type InvitationSource,
} from "@qllh/domain";
import { addSeconds } from "../../m01/shared";
import { nextCode } from "../shared/codes";
import { teacherTransaction, type M02Actor } from "../shared/context";
import {
  personKey,
  withCapacityLock,
  type CapacityLock,
} from "../shared/coordinator";
import { m02Error } from "../shared/errors";
import { M02_EVENTS } from "../shared/events";
import { assertSeatAvailable } from "../shared/occupancy";
import { feeTermsView, jsonOrNull } from "../shared/fees";
import { readM02NumberSetting } from "../shared/settings";
import { ownedClass, record } from "./common";
import { endWaitlist, waitingCount } from "./placement";

// ---------------------------------------------------------------------------
// Hết hạn dưới khóa
// ---------------------------------------------------------------------------

/** Chuyển lời mời PENDING quá hạn của các lớp đã khóa sang EXPIRED. */
export async function expireStale(
  tx: Prisma.TransactionClient,
  lock: CapacityLock,
  requestId: string,
) {
  const stale = await tx.invitation.findMany({
    where: {
      workspaceId: lock.workspace.id,
      classId: { in: [...lock.classes.keys()] },
      status: "PENDING",
      expiresAt: { lte: lock.now },
    },
    select: { id: true },
  });
  for (const invitation of stale)
    await expireInvitation(tx, invitation.id, lock.now, requestId);
  return stale.length;
}

export async function expireInvitation(
  tx: Prisma.TransactionClient,
  invitationId: string,
  now: Date,
  requestId: string,
) {
  const changed = await tx.invitation.updateMany({
    where: { id: invitationId, status: "PENDING", expiresAt: { lte: now } },
    data: { status: "EXPIRED", endedAt: now, version: { increment: 1 } },
  });
  if (changed.count !== 1) return false;
  const invitation = await tx.invitation.findUniqueOrThrow({
    where: { id: invitationId },
  });
  await tx.seatHold.updateMany({
    where: { invitationId, status: "HELD" },
    data: { status: "EXPIRED", endedAt: now },
  });
  if (invitation.applicationId)
    await tx.application.updateMany({
      where: { id: invitation.applicationId, status: "INVITED" },
      data: { status: "EXPIRED", version: { increment: 1 } },
    });
  await record(tx, {
    event: M02_EVENTS.invitationExpired,
    workspaceId: invitation.workspaceId,
    targetType: "Invitation",
    targetId: invitationId,
    requestId,
    dedupeKey: `${M02_EVENTS.invitationExpired}:${invitationId}`,
    payload: { invitationId, classId: invitation.classId },
  });
  await notifySeatIfWaitlist(
    tx,
    invitation.workspaceId,
    invitation.classId,
    requestId,
    now,
  );
  return true;
}

/** INVITATION-037: có chỗ trống mới khi lớp có waitlist → chỉ báo giáo viên. */
async function notifySeatIfWaitlist(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  classId: string,
  requestId: string,
  now: Date,
) {
  if ((await waitingCount(tx, workspaceId, classId)) === 0) return;
  await record(tx, {
    event: M02_EVENTS.waitlistSeatAvailable,
    workspaceId,
    targetType: "Classroom",
    targetId: classId,
    requestId,
    // Gộp theo phút để không spam khi nhiều chỗ trả cùng lúc.
    dedupeKey: `${M02_EVENTS.waitlistSeatAvailable}:${classId}:${now.toISOString().slice(0, 16)}`,
    payload: { classId },
  });
}

// ---------------------------------------------------------------------------
// Phát hành
// ---------------------------------------------------------------------------

export type IssueInput = {
  classId: string;
  email: string;
  name?: string | null;
  applicationId?: string | null;
  message?: string | null;
  feeOverride?: string | null;
  feeReason?: string | null;
  waitlistBypassReason?: string | null;
  replacesId?: string | null;
  /** Lựa chọn học phí của học viên (Q15); không gửi thì lấy mặc định của lớp. */
  feeChoice?: unknown;
  /**
   * Nội bộ: chính sách thu cần giữ (phát hành lại giữ chính sách và lựa chọn
   * của lời mời cũ). Không có thì chụp chính sách hiện tại của lớp; học phí
   * riêng chỉ đổi số tiền, không đổi hình thức hay chính sách.
   */
  feeTerms?: { policy: FeePolicy; choice: FeeChoice | null };
};

/**
 * Phát hành một lời mời trong khóa đã giữ. Ném DomainError khi không hợp lệ;
 * gọi trong savepoint nếu là một dòng của lô.
 */
export async function issueInLock(
  tx: Prisma.TransactionClient,
  lock: CapacityLock,
  input: IssueInput,
  meta: { actorId: string; requestId: string },
) {
  const workspaceId = lock.workspace.id;
  const locked = lock.classes.get(input.classId);
  if (!locked || locked.status !== "ACTIVE")
    throw m02Error("CLASS_STATE_INVALID");
  if (lock.workspace.status !== "ACTIVE") throw m02Error("WORKSPACE_LOCKED");
  const classroom = await tx.classroom.findUniqueOrThrow({
    where: { id: input.classId },
  });
  const email = input.email.trim().toLowerCase();

  const pending = await tx.invitation.findFirst({
    where: {
      workspaceId,
      classId: input.classId,
      emailNormalized: email,
      status: "PENDING",
    },
  });
  if (pending) {
    if (isInvitationLive(pending.status, pending.expiresAt, lock.now))
      throw m02Error("INVITATION_PENDING_EXISTS");
    await expireInvitation(tx, pending.id, lock.now, meta.requestId);
  }

  const student = await tx.user.findFirst({
    where: { email, role: "STUDENT" },
    select: { id: true },
  });
  const member = await tx.membership.findFirst({
    where: {
      workspaceId,
      classId: input.classId,
      status: { in: ["ACTIVE", "PAUSED"] },
      student: { user: { email } },
    },
    select: { id: true },
  });
  if (member) throw m02Error("ALREADY_MEMBER");

  // Liên kết đơn hiện hành của cùng email (INVITATION-011).
  const application = input.applicationId
    ? await tx.application.findFirst({
        where: { id: input.applicationId, workspaceId, classId: input.classId },
      })
    : await tx.application.findFirst({
        where: {
          workspaceId,
          classId: input.classId,
          emailNormalized: email,
          status: { in: ["PENDING", "WAITLISTED"] },
        },
      });
  if (input.applicationId && !application)
    throw new DomainError("NOT_FOUND", undefined, 404);
  const reissue = Boolean(input.replacesId);
  if (
    application &&
    !reissue &&
    application.status !== "PENDING" &&
    application.status !== "WAITLISTED"
  )
    throw m02Error("APPLICATION_STATE_INVALID");

  const waitlistEntry = application
    ? await tx.waitlistEntry.findFirst({
        where: {
          workspaceId,
          applicationId: application.id,
          status: "WAITING",
        },
      })
    : null;
  let source: InvitationSource = application
    ? waitlistEntry
      ? "WAITLIST"
      : "APPLICATION"
    : "DIRECT";
  if (!application) {
    const known = await tx.workspaceStudent.findFirst({
      where: { workspaceId, user: { email } },
      select: { id: true },
    });
    if (known) {
      const past = await tx.membership.findFirst({
        where: { workspaceId, classId: input.classId, studentId: known.id },
        select: { id: true },
      });
      source = past ? "REJOIN" : "EXISTING_STUDENT";
    }
  }

  // INVITATION-038: vượt hàng chờ (mời trực tiếp, hoặc không phải đầu hàng) cần lý do.
  if (!reissue) {
    const waiting = await waitingCount(tx, workspaceId, input.classId);
    let bypass = waiting > 0 && !waitlistEntry && source !== "APPLICATION";
    if (waitlistEntry) {
      const ahead = await tx.waitlistEntry.count({
        where: {
          workspaceId,
          classId: input.classId,
          status: "WAITING",
          positionKey: { lt: waitlistEntry.positionKey },
        },
      });
      bypass = ahead > 0;
    }
    if (bypass && !input.waitlistBypassReason?.trim())
      throw m02Error("WAITLIST_BYPASS_REASON_REQUIRED", undefined, 400);
  }

  const key = personKey({ userId: student?.id, email });
  await assertSeatAvailable(tx, lock, {
    classId: input.classId,
    personKey: key,
  });

  const feeSnapshot =
    input.feeOverride != null ? BigInt(input.feeOverride) : classroom.baseFee;
  const classPolicy = feeTermsView(classroom).feePolicy;
  const feePolicy = input.feeTerms?.policy ?? classPolicy;
  const feeChoice = input.feeTerms
    ? input.feeTerms.choice
    : resolveFeeChoice(feePolicy, input.feeChoice);
  if (feeChoice === undefined)
    throw m02Error("FEE_CHOICE_INVALID", undefined, 400);
  const feeDiffers =
    feeSnapshot !== classroom.baseFee ||
    !sameFeePolicy(feePolicy, classPolicy);
  if (feeDiffers && !input.feeReason?.trim())
    throw new DomainError("VALIDATION_FAILED", undefined, 400, {
      fields: ["feeReason"],
    });

  const hours = await readM02NumberSetting(
    tx,
    "admission.invitation_hold_hours",
  );
  const expiresAt = addSeconds(lock.now, hours * 3600);
  const code = await nextCode(tx, workspaceId, "LM");
  const invitation = await tx.invitation.create({
    data: {
      workspaceId,
      classId: input.classId,
      applicationId: application?.id ?? null,
      waitlistEntryId: waitlistEntry?.id ?? null,
      replacesId: input.replacesId ?? null,
      code,
      source,
      emailNormalized: email,
      recipientName: input.name ?? application?.name ?? null,
      userId: student?.id ?? null,
      message: input.message ?? null,
      feeSnapshot,
      feeUnit: feePolicy.unit,
      feePolicy,
      feeChoice: jsonOrNull(feeChoice),
      feeReason: feeDiffers ? input.feeReason!.trim() : null,
      waitlistBypassReason: input.waitlistBypassReason?.trim() || null,
      issuedAt: lock.now,
      expiresAt,
      issuedById: meta.actorId,
    },
  });
  await tx.seatHold.create({
    data: {
      workspaceId,
      classId: input.classId,
      invitationId: invitation.id,
      personKey: key,
      emailNormalized: email,
      userId: student?.id ?? null,
      expiresAt,
    },
  });
  if (application) {
    await tx.application.update({
      where: { id: application.id },
      data: {
        status: "INVITED",
        reviewedAt: lock.now,
        reviewedById: meta.actorId,
        version: { increment: 1 },
      },
    });
    await endWaitlist(tx, workspaceId, application.id, "INVITED", lock.now);
  }
  await record(tx, {
    event: reissue
      ? M02_EVENTS.invitationReissued
      : M02_EVENTS.invitationIssued,
    actorId: meta.actorId,
    workspaceId,
    targetType: "Invitation",
    targetId: invitation.id,
    requestId: meta.requestId,
    dedupeKey: `invitation:${invitation.id}:v${invitation.tokenVersion}`,
    reason: input.waitlistBypassReason ?? undefined,
    after: {
      code,
      source,
      classId: input.classId,
      expiresAt: expiresAt.toISOString(),
    },
    payload: {
      invitationId: invitation.id,
      tokenVersion: invitation.tokenVersion,
    },
  });
  return { invitationId: invitation.id, code, expiresAt };
}

/** Chạy `work` trong SAVEPOINT để một dòng lỗi không hỏng cả lô. */
export async function withSavepoint<T>(
  tx: Prisma.TransactionClient,
  name: string,
  work: () => Promise<T>,
) {
  const point = `sp_${name.replace(/[^a-z0-9_]/gi, "")}`;
  await tx.$executeRawUnsafe(`SAVEPOINT ${point}`);
  try {
    const result = await work();
    await tx.$executeRawUnsafe(`RELEASE SAVEPOINT ${point}`);
    return result;
  } catch (error) {
    await tx.$executeRawUnsafe(`ROLLBACK TO SAVEPOINT ${point}`);
    throw error;
  }
}

export function bulkOutcome(error: unknown): BulkOutcome {
  if (error instanceof DomainError) {
    const known: BulkOutcome[] = [
      "CLASS_FULL",
      "WORKSPACE_STUDENT_LIMIT",
      "WAITLIST_FULL",
      "INVITATION_PENDING_EXISTS",
      "ALREADY_MEMBER",
      "WAITLIST_BYPASS_REASON_REQUIRED",
      "CONSENT_REQUIRED",
    ];
    if ((known as string[]).includes(error.code))
      return error.code as BulkOutcome;
    if (error.code === "NOT_FOUND" || error.code === "CLASS_NOT_FOUND")
      return "NOT_FOUND";
    return "STATE_CHANGED";
  }
  return "ERROR";
}

/** Mời trực tiếp ≤20 email (INVITATION-001/005/045): kết quả từng dòng. */
export async function issueClassInvitations(
  actor: M02Actor,
  classId: string,
  rawInput: unknown,
) {
  const input = invitationIssueSchema.parse(rawInput);
  return teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      await ownedClass(tx, workspaceId, classId);
      return withCapacityLock(
        tx,
        { workspaceId, classIds: [classId] },
        async (lock) => {
          await expireStale(tx, lock, actor.requestId);
          const results: Array<{
            email: string;
            outcome: BulkOutcome;
            code?: string;
          }> = [];
          const seen = new Set<string>();
          for (const [index, recipient] of input.recipients.entries()) {
            if (seen.has(recipient.email)) {
              results.push({
                email: recipient.email,
                outcome: "INVITATION_PENDING_EXISTS",
              });
              continue;
            }
            seen.add(recipient.email);
            try {
              const issued = await withSavepoint(tx, `invite_${index}`, () =>
                issueInLock(
                  tx,
                  lock,
                  {
                    classId,
                    email: recipient.email,
                    name: recipient.name,
                    message: input.message,
                    feeOverride: input.feeOverride,
                    feeReason: input.feeReason,
                    feeChoice: input.feeChoice,
                    waitlistBypassReason: input.waitlistBypassReason,
                  },
                  { actorId: actor.id, requestId: actor.requestId },
                ),
              );
              results.push({
                email: recipient.email,
                outcome: "ISSUED",
                code: issued.code,
              });
            } catch (error) {
              if (input.recipients.length === 1) throw error;
              results.push({
                email: recipient.email,
                outcome: bulkOutcome(error),
              });
            }
          }
          return { results };
        },
      );
    },
  );
}

// ---------------------------------------------------------------------------
// Gửi lại, thu hồi, phát hành lại
// ---------------------------------------------------------------------------

async function ownedInvitation(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  id: string,
) {
  const invitation = await tx.invitation.findFirst({
    where: { id, workspaceId },
  });
  if (!invitation) throw new DomainError("NOT_FOUND", undefined, 404);
  return invitation;
}

/** INVITATION-019/020: xoay token, không đổi expiresAt, cách ≥60 giây, ≤3 lần. */
export async function resendInvitation(actor: M02Actor, invitationId: string) {
  return teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      const found = await ownedInvitation(tx, workspaceId, invitationId);
      return withCapacityLock(
        tx,
        { workspaceId, classIds: [found.classId] },
        async (lock) => {
          await expireStale(tx, lock, actor.requestId);
          const invitation = await tx.invitation.findUniqueOrThrow({
            where: { id: invitationId },
          });
          if (invitation.status === "EXPIRED")
            throw m02Error("INVITATION_EXPIRED");
          if (invitation.status !== "PENDING")
            throw m02Error("INVITATION_NOT_PENDING");
          if (invitation.manualResendCount >= M02_LIMITS.manualResendMax)
            throw m02Error("INVITATION_RESEND_LIMIT");
          const last = invitation.lastSentAt ?? invitation.issuedAt;
          if (
            lock.now.getTime() - last.getTime() <
            M02_LIMITS.resendCooldownSeconds * 1000
          )
            throw m02Error("RESEND_TOO_SOON");
          const updated = await tx.invitation.update({
            where: { id: invitationId },
            data: {
              tokenVersion: { increment: 1 },
              tokenHash: null,
              manualResendCount: { increment: 1 },
              lastSentAt: lock.now,
              deliveryStatus: "QUEUED",
              version: { increment: 1 },
            },
          });
          await record(tx, {
            event: M02_EVENTS.invitationResent,
            actorId: actor.id,
            workspaceId,
            targetType: "Invitation",
            targetId: invitationId,
            requestId: actor.requestId,
            dedupeKey: `invitation:${invitationId}:v${updated.tokenVersion}`,
            payload: { invitationId, tokenVersion: updated.tokenVersion },
          });
          return {
            manualResendCount: updated.manualResendCount,
            expiresAt: updated.expiresAt,
          };
        },
      );
    },
  );
}

/**
 * Kết thúc một lời mời PENDING (thu hồi / từ chối) và nhả giữ chỗ.
 * Trạng thái đơn theo Q01.
 */
export async function endPendingInvitation(
  tx: Prisma.TransactionClient,
  lock: CapacityLock,
  invitationId: string,
  outcome: {
    status: "REVOKED" | "DECLINED";
    applicationStatus: "CANCELLED" | "WITHDRAWN" | "INVITED";
    reason?: string | null;
  },
  meta: { actorId?: string; requestId: string },
) {
  const invitation = await tx.invitation.findUniqueOrThrow({
    where: { id: invitationId },
  });
  if (invitation.status === "PENDING" && invitation.expiresAt <= lock.now) {
    await expireInvitation(tx, invitationId, lock.now, meta.requestId);
    throw m02Error("INVITATION_EXPIRED");
  }
  if (invitation.status !== "PENDING") throw m02Error("INVITATION_NOT_PENDING");
  await tx.invitation.update({
    where: { id: invitationId },
    data: {
      status: outcome.status,
      endedAt: lock.now,
      endReason: outcome.reason ?? null,
      version: { increment: 1 },
    },
  });
  await tx.seatHold.updateMany({
    where: { invitationId, status: "HELD" },
    data: { status: "RELEASED", endedAt: lock.now },
  });
  if (invitation.applicationId && outcome.applicationStatus !== "INVITED")
    await tx.application.updateMany({
      where: { id: invitation.applicationId, status: "INVITED" },
      data: { status: outcome.applicationStatus, version: { increment: 1 } },
    });
  await notifySeatIfWaitlist(
    tx,
    invitation.workspaceId,
    invitation.classId,
    meta.requestId,
    lock.now,
  );
  return invitation;
}

export async function revokeInvitation(
  actor: M02Actor,
  invitationId: string,
  rawInput: unknown,
) {
  const input = invitationRevokeSchema.parse(rawInput);
  return teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      const found = await ownedInvitation(tx, workspaceId, invitationId);
      return withCapacityLock(
        tx,
        { workspaceId, classIds: [found.classId] },
        async (lock) => {
          await endPendingInvitation(
            tx,
            lock,
            invitationId,
            {
              status: "REVOKED",
              applicationStatus: "CANCELLED",
              reason: input.reason,
            },
            { actorId: actor.id, requestId: actor.requestId },
          );
          await record(tx, {
            event: M02_EVENTS.invitationRevoked,
            actorId: actor.id,
            workspaceId,
            targetType: "Invitation",
            targetId: invitationId,
            requestId: actor.requestId,
            reason: input.reason,
            dedupeKey: `${M02_EVENTS.invitationRevoked}:${invitationId}`,
            payload: { invitationId },
          });
          return { status: "REVOKED" as const };
        },
      );
    },
  );
}

/** INVITATION-022: sai email → thu hồi + lời mời mới trong cùng transaction. */
export async function reissueInvitation(
  actor: M02Actor,
  invitationId: string,
  rawInput: unknown,
) {
  const input = invitationReissueSchema.parse(rawInput);
  return teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      const found = await ownedInvitation(tx, workspaceId, invitationId);
      return withCapacityLock(
        tx,
        { workspaceId, classIds: [found.classId] },
        async (lock) => {
          const old = await endPendingInvitation(
            tx,
            lock,
            invitationId,
            {
              status: "REVOKED",
              applicationStatus: "INVITED",
              reason: input.reason,
            },
            { actorId: actor.id, requestId: actor.requestId },
          );
          await record(tx, {
            event: M02_EVENTS.invitationRevoked,
            actorId: actor.id,
            workspaceId,
            targetType: "Invitation",
            targetId: invitationId,
            requestId: actor.requestId,
            reason: input.reason,
            dedupeKey: `${M02_EVENTS.invitationRevoked}:${invitationId}`,
            payload: { invitationId, reissued: true },
          });
          return issueInLock(
            tx,
            lock,
            {
              classId: old.classId,
              email: input.email,
              name: input.name ?? old.recipientName,
              applicationId: old.applicationId,
              message: old.message,
              feeOverride: old.feeSnapshot.toString(),
              feeTerms: (() => {
                const terms = feeTermsView(old);
                return { policy: terms.feePolicy, choice: terms.feeChoice };
              })(),
              feeReason: old.feeReason ?? "REISSUE",
              replacesId: old.id,
            },
            { actorId: actor.id, requestId: actor.requestId },
          );
        },
      );
    },
  );
}

// ---------------------------------------------------------------------------
// Danh sách cho giáo viên (INVITATION-047) — không lộ userId/tài khoản
// ---------------------------------------------------------------------------

export async function listInvitations(actor: M02Actor, rawQuery: unknown) {
  const query = invitationListQuerySchema.parse(rawQuery);
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const now = new Date();
      const where: Prisma.InvitationWhereInput = {
        workspaceId,
        ...(query.classId ? { classId: query.classId } : {}),
        ...(query.q
          ? {
              OR: [
                { emailNormalized: { contains: query.q.toLowerCase() } },
                { code: { contains: query.q.toUpperCase() } },
                { recipientName: { contains: query.q, mode: "insensitive" } },
              ],
            }
          : {}),
      };
      if (query.status === "EXPIRED")
        where.OR = [
          { status: "EXPIRED" },
          { status: "PENDING", expiresAt: { lte: now } },
        ];
      else if (query.status === "PENDING")
        Object.assign(where, { status: "PENDING", expiresAt: { gt: now } });
      else if (query.status) where.status = query.status;
      const rows = await tx.invitation.findMany({
        where,
        orderBy: [{ issuedAt: "desc" }, { id: "desc" }],
        take: query.limit + 1,
        ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
        include: { classroom: { select: { code: true, name: true } } },
      });
      const page = rows.slice(0, query.limit);
      return {
        items: page.map((row) => invitationTeacherView(row, now)),
        nextCursor: rows.length > query.limit ? page.at(-1)!.id : null,
      };
    },
  );
}

export function invitationTeacherView(
  row: {
    id: string;
    code: string;
    source: InvitationSource;
    emailNormalized: string;
    recipientName: string | null;
    status: string;
    feeSnapshot: bigint;
    feeUnit: FeeUnit;
    feePolicy: Prisma.JsonValue;
    feeChoice: Prisma.JsonValue;
    issuedAt: Date;
    expiresAt: Date;
    deliveryStatus: string;
    manualResendCount: number;
    lastSentAt: Date | null;
    endReason: string | null;
    classId: string;
    applicationId: string | null;
    classroom: { code: string; name: string };
  },
  now: Date,
) {
  const expired = row.status === "PENDING" && row.expiresAt <= now;
  return {
    id: row.id,
    code: row.code,
    source: row.source,
    email: row.emailNormalized,
    recipientName: row.recipientName,
    status: expired ? "EXPIRED" : row.status,
    fee: row.feeSnapshot,
    ...feeTermsView(row),
    issuedAt: row.issuedAt,
    expiresAt: row.expiresAt,
    deliveryStatus: row.deliveryStatus,
    manualResendCount: row.manualResendCount,
    lastSentAt: row.lastSentAt,
    endReason: row.endReason,
    classId: row.classId,
    classCode: row.classroom.code,
    className: row.classroom.name,
    applicationId: row.applicationId,
  };
}

/** Lời mời của sweeper: mở ngữ cảnh SYSTEM theo workspace, khóa lớp, hết hạn. */
export async function expireInvitationBySweeper(
  invitation: { id: string; workspaceId: string; classId: string },
  requestId: string,
) {
  return m02ContextTransaction(
    { role: "SYSTEM", workspaceId: invitation.workspaceId, requestId },
    (tx) =>
      withCapacityLock(
        tx,
        { workspaceId: invitation.workspaceId, classIds: [invitation.classId] },
        (lock) => expireInvitation(tx, invitation.id, lock.now, requestId),
      ),
  );
}
