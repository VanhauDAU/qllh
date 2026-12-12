/**
 * Phía người nhận và học viên (thiết kế 8.6, 8.7, 8.8; Q04): mở liên kết lời
 * mời, tạo tài khoản Student bằng token, nhận/từ chối, đơn và lớp của tôi.
 */
import {
  db,
  m02ContextTransaction,
  Prisma,
  studentTransaction,
} from "@qllh/database";
import {
  admissionFormConfigSchema,
  applicationSubmitSchema,
  defaultAdmissionFormConfig,
  DomainError,
  effectiveAdmission,
  invitationAcceptSchema,
  invitationDeclineSchema,
  isInvitationLive,
  M02_POLICY_VERSIONS,
  normalizeEmail,
  openApplicationStatuses,
  toSearchText,
  type FeeUnit,
} from "@qllh/domain";
import { z } from "zod";
import { createId, jsonObject } from "../../m01/shared";
import { feeTermsView } from "../shared/fees";
import { nextCode } from "../shared/codes";
import {
  dbNow,
  withCapacityLock,
  type CapacityLock,
} from "../shared/coordinator";
import { m02Error } from "../shared/errors";
import { M02_EVENTS } from "../shared/events";
import { runMembershipHooks } from "../shared/membership-hooks";
import { workspacePersonCount } from "../shared/occupancy";
import { readMinorPolicyVersion } from "../shared/settings";
import { record } from "./common";
import { endPendingInvitation } from "./invitations";
import { waitlistPosition } from "./placement";
import {
  applyFormConfig,
  placeApplication,
  updateApplicationSupplement,
  withdrawApplication,
} from "./public";
import { consumeRateLimit, hashToken, rateKeys } from "./security";
import { currentFormVersion } from "./settings";

export type StudentActor = {
  id: string;
  role: "STUDENT";
  email: string;
  requestId: string;
};

async function lookupInvitationToken(token: string) {
  const [row] = await db.$queryRaw<
    Array<{ workspaceId: string; invitationId: string }>
  >`
    SELECT * FROM m02_invitation_token(${hashToken(token)})`;
  if (!row) throw new DomainError("TOKEN_INVALID_OR_EXPIRED", undefined, 400);
  return row;
}

function invitationPublicView(
  invitation: {
    code: string;
    emailNormalized: string;
    recipientName: string | null;
    message: string | null;
    feeSnapshot: bigint;
    feeUnit: FeeUnit;
    feePolicy: Prisma.JsonValue;
    feeChoice: Prisma.JsonValue;
    expiresAt: Date;
    status: string;
    classroom: {
      code: string;
      name: string;
      mode: string;
      expectedStart: Date | null;
      timezone: string;
      course: { name: string };
    };
  },
  workspaceName: string,
  now: Date,
) {
  return {
    code: invitation.code,
    email: invitation.emailNormalized,
    recipientName: invitation.recipientName,
    message: invitation.message,
    fee: invitation.feeSnapshot,
    ...feeTermsView(invitation),
    expiresAt: invitation.expiresAt,
    status: isInvitationLive(
      invitation.status as "PENDING",
      invitation.expiresAt,
      now,
    )
      ? "PENDING"
      : invitation.status === "PENDING"
        ? "EXPIRED"
        : invitation.status,
    classCode: invitation.classroom.code,
    className: invitation.classroom.name,
    courseName: invitation.classroom.course.name,
    mode: invitation.classroom.mode,
    expectedStart: invitation.classroom.expectedStart,
    timezone: invitation.classroom.timezone,
    workspaceName,
  };
}

/**
 * Trang /loi-moi/[token]: trả thông tin lời mời và bước tiếp theo
 * (CREATE_ACCOUNT | SIGN_IN | ROLE_NOT_ELIGIBLE | ENDED). Chỉ người cầm link
 * (sở hữu email) thấy trạng thái tài khoản của chính email đó.
 */
export async function openInvitationLink(token: string, requestId: string) {
  const row = await lookupInvitationToken(token);
  return m02ContextTransaction(
    { role: "SYSTEM", workspaceId: row.workspaceId, requestId },
    async (tx) => {
      const invitation = await tx.invitation.findUniqueOrThrow({
        where: { id: row.invitationId },
        include: {
          classroom: { include: { course: { select: { name: true } } } },
        },
      });
      const workspace = await tx.workspace.findUniqueOrThrow({
        where: { id: row.workspaceId },
        select: { name: true },
      });
      const now = await dbNow(tx);
      const view = invitationPublicView(invitation, workspace.name, now);
      const user = await tx.user.findUnique({
        where: { email: invitation.emailNormalized },
        select: { role: true },
      });
      const next =
        view.status !== "PENDING"
          ? "ENDED"
          : !user
            ? "CREATE_ACCOUNT"
            : user.role === "STUDENT"
              ? "SIGN_IN"
              : "ROLE_NOT_ELIGIBLE";
      return { ...view, next };
    },
  );
}

/**
 * Q04 bước 1: tạo tài khoản Student ACTIVE từ token (email cố định, coi như
 * đã xác minh). passwordHash do adapter Better Auth tạo. Token dùng một lần.
 */
export async function activateStudentFromInvitation(input: {
  token: string;
  name: string;
  phoneE164: string;
  passwordHash: string;
  locale: "vi" | "en" | "zh-CN";
  timezone: string;
  requestId: string;
}) {
  const row = await lookupInvitationToken(input.token);
  try {
    return await m02ContextTransaction(
      {
        role: "SYSTEM",
        workspaceId: row.workspaceId,
        requestId: input.requestId,
      },
      async (tx) => {
        const invitation = await tx.invitation.findUniqueOrThrow({
          where: { id: row.invitationId },
        });
        const now = await dbNow(tx);
        if (!isInvitationLive(invitation.status, invitation.expiresAt, now))
          throw m02Error("INVITATION_NOT_PENDING");
        if (
          invitation.tokenUsedAt ||
          invitation.tokenHash !== hashToken(input.token)
        )
          throw new DomainError("TOKEN_INVALID_OR_EXPIRED", undefined, 400);
        const email = invitation.emailNormalized;
        if (
          await tx.user.findUnique({ where: { email }, select: { id: true } })
        )
          throw new DomainError("EMAIL_ALREADY_EXISTS", undefined, 409);
        const userId = createId();
        await tx.user.create({
          data: {
            id: userId,
            name: input.name,
            email,
            emailVerified: true,
            phoneE164: input.phoneE164,
            role: "STUDENT",
            status: "ACTIVE",
          },
        });
        await tx.account.create({
          data: {
            id: createId(),
            accountId: userId,
            providerId: "credential",
            userId,
            password: input.passwordHash,
          },
        });
        await tx.$executeRaw`SELECT set_config('app.user_id', ${userId}, true)`;
        await tx.userProfile.create({
          data: { userId, locale: input.locale, timezone: input.timezone },
        });
        await tx.invitation.update({
          where: { id: invitation.id },
          data: { userId, tokenUsedAt: now, version: { increment: 1 } },
        });
        // Hold đổi sang khóa tài khoản để không đếm một người hai lần (8.2).
        await tx.seatHold.updateMany({
          where: { invitationId: invitation.id, status: "HELD" },
          data: { userId, personKey: `u:${userId}` },
        });
        if (invitation.applicationId)
          await tx.application.updateMany({
            where: { id: invitation.applicationId, userId: null },
            data: { userId },
          });
        await record(tx, {
          event: M02_EVENTS.studentActivated,
          actorId: userId,
          workspaceId: row.workspaceId,
          targetType: "User",
          targetId: userId,
          requestId: input.requestId,
          dedupeKey: `${M02_EVENTS.studentActivated}:${userId}`,
          after: {
            role: "STUDENT",
            status: "ACTIVE",
            invitationId: invitation.id,
          },
          payload: { userId, invitationId: invitation.id },
        });
        return { userId, email, invitationId: invitation.id };
      },
    );
  } catch (error) {
    if ((error as { code?: string }).code === "P2002")
      throw new DomainError("EMAIL_ALREADY_EXISTS", undefined, 409);
    throw error;
  }
}

/** Gửi lại liên kết lời mời tới đúng email được mời (trung tính, có giới hạn). */
export async function requestInvitationLink(
  rawInput: unknown,
  requestId: string,
) {
  const { email } = z
    .object({
      email: z.string().trim().max(254).email().transform(normalizeEmail),
    })
    .parse(rawInput);
  await consumeRateLimit(rateKeys.access(email), 5, 3600);
  const pending = await m02ContextTransaction(
    // Quét chỉ đọc xuyên workspace (policy invitation_system_scan).
    { role: "SYSTEM", workspaceId: "", requestId },
    (tx) =>
      tx.invitation.findMany({
        where: {
          emailNormalized: email,
          status: "PENDING",
          expiresAt: { gt: new Date() },
        },
        select: { id: true, workspaceId: true },
        take: 20,
      }),
  );
  for (const invitation of pending)
    await m02ContextTransaction(
      { role: "SYSTEM", workspaceId: invitation.workspaceId, requestId },
      async (tx) => {
        const updated = await tx.invitation.update({
          where: { id: invitation.id },
          data: {
            tokenVersion: { increment: 1 },
            tokenHash: null,
            tokenUsedAt: null,
            deliveryStatus: "QUEUED",
          },
        });
        await record(tx, {
          event: M02_EVENTS.invitationLinkRequested,
          workspaceId: invitation.workspaceId,
          targetType: "Invitation",
          targetId: invitation.id,
          requestId,
          dedupeKey: `invitation:${invitation.id}:v${updated.tokenVersion}`,
          payload: {
            invitationId: invitation.id,
            tokenVersion: updated.tokenVersion,
          },
        });
      },
    );
  return { status: "CHECK_EMAIL" as const };
}

// ---------------------------------------------------------------------------
// Học viên: lời mời của tôi, nhận, từ chối
// ---------------------------------------------------------------------------

export async function listMyInvitations(actor: StudentActor) {
  return studentTransaction(actor, async (tx) => {
    const now = new Date();
    const rows = await tx.invitation.findMany({
      where: { emailNormalized: normalizeEmail(actor.email) },
      orderBy: { issuedAt: "desc" },
      take: 50,
      include: {
        classroom: { include: { course: { select: { name: true } } } },
        workspace: { select: { name: true } },
      },
    });
    return rows.map((row) => ({
      id: row.id,
      ...invitationPublicView(row, row.workspace.name, now),
    }));
  });
}

async function locateMyInvitation(actor: StudentActor, invitationId: string) {
  const found = await studentTransaction(actor, (tx) =>
    tx.invitation.findFirst({
      where: { id: invitationId },
      select: {
        id: true,
        workspaceId: true,
        classId: true,
        emailNormalized: true,
      },
    }),
  );
  if (!found) throw new DomainError("NOT_FOUND", undefined, 404);
  if (found.emailNormalized !== normalizeEmail(actor.email))
    throw m02Error("INVITATION_NOT_FOR_ACCOUNT");
  return found;
}

function acceptContext(actor: StudentActor, workspaceId: string) {
  return {
    role: "INVITATION_ACCEPT" as const,
    workspaceId,
    userId: actor.id,
    userEmail: normalizeEmail(actor.email),
    requestId: actor.requestId,
  };
}

/** Guard bảo vệ trẻ em (Q06). Chưa có chính sách → chỉ dữ liệu giả. */
export async function assertAgeGuard(
  tx: Prisma.TransactionClient,
  userId: string,
  invitationId: string,
) {
  const policyVersion = await readMinorPolicyVersion(tx);
  if (!policyVersion) {
    if (process.env.REAL_DATA_ENABLED === "true")
      throw m02Error(
        "CONSENT_REQUIRED",
        { reason: "POLICY_NOT_APPROVED" },
        403,
      );
    return;
  }
  const assessment = await tx.ageAssessment.findFirst({
    where: { userId, policyVersion },
    orderBy: { assessedAt: "desc" },
  });
  if (!assessment || assessment.band === "UNKNOWN")
    throw m02Error(
      "CONSENT_REQUIRED",
      { reason: "AGE_ASSESSMENT_REQUIRED" },
      403,
    );
  if (assessment.band === "GUARDIAN_REQUIRED") {
    const consent = await tx.consentRecord.findFirst({
      where: {
        purpose: "GUARDIAN_ENROLMENT",
        status: "GRANTED",
        policyVersion,
        OR: [{ invitationId }, { userId }],
      },
      orderBy: { createdAt: "desc" },
    });
    if (!consent)
      throw m02Error(
        "CONSENT_REQUIRED",
        { reason: "GUARDIAN_CONSENT_REQUIRED" },
        403,
      );
  }
}

/**
 * Ghi "vào lớp" cho một lời mời PENDING dưới khóa sức chứa (8.7 bước 2–4):
 * dùng chung cho học viên nhận lời và giáo viên thêm thẳng học viên có sẵn.
 * `addedBy` có giá trị khi giáo viên thêm (không ghi đồng ý thay học viên).
 */
export async function enrollInLock(
  tx: Prisma.TransactionClient,
  lock: CapacityLock,
  input: {
    invitationId: string;
    userId: string;
    actorId: string;
    requestId: string;
    addedBy?: string;
  },
) {
  const { invitationId, userId } = input;
  const invitation = await tx.invitation.findUniqueOrThrow({
    where: { id: invitationId },
  });
  const workspaceId = invitation.workspaceId;
  const classId = invitation.classId;
  if (invitation.status === "ACCEPTED") {
    const existing = await tx.membership.findFirst({
      where: { invitationId, student: { userId } },
      include: { student: { select: { code: true } } },
    });
    if (existing)
      return {
        membershipId: existing.id,
        studentCode: existing.student.code,
        classId: existing.classId,
      };
    throw m02Error("INVITATION_NOT_FOR_ACCOUNT");
  }
  if (invitation.status === "PENDING" && invitation.expiresAt <= lock.now)
    throw m02Error("INVITATION_EXPIRED");
  if (invitation.status !== "PENDING") throw m02Error("INVITATION_NOT_PENDING");
  if (lock.workspace.status !== "ACTIVE") throw m02Error("WORKSPACE_LOCKED");
  if (lock.classes.get(classId)?.status !== "ACTIVE")
    throw m02Error("CLASS_STATE_INVALID");
  const hold = await tx.seatHold.findFirst({
    where: { invitationId, status: "HELD" },
  });
  if (!hold || hold.expiresAt <= lock.now) throw m02Error("INVITATION_EXPIRED");
  const locked = await tx.accountLock.findFirst({
    where: {
      userId,
      releasedAt: null,
      OR: [{ expiresAt: null }, { expiresAt: { gt: lock.now } }],
    },
    select: { id: true },
  });
  if (locked) throw new DomainError("ACCOUNT_NOT_ACTIVE", undefined, 403);
  await assertAgeGuard(tx, userId, invitationId);

  const student =
    (await tx.workspaceStudent.findFirst({
      where: { workspaceId, userId },
    })) ??
    (await tx.workspaceStudent.create({
      data: {
        workspaceId,
        userId,
        code: await nextCode(tx, workspaceId, "HV"),
        joinedAt: lock.now,
      },
    }));
  const membership = await tx.membership.create({
    data: {
      workspaceId,
      classId,
      studentId: student.id,
      invitationId,
      status: "ACTIVE",
      joinedAt: lock.now,
    },
  });
  await tx.membershipChange.create({
    data: {
      workspaceId,
      membershipId: membership.id,
      toStatus: "ACTIVE",
      source: input.addedBy ? "TEACHER_ADDED" : "INVITATION_ACCEPTED",
      effectiveAt: lock.now,
      actorId: input.actorId,
    },
  });
  await tx.receivable.create({
    data: {
      workspaceId,
      membershipId: membership.id,
      code: await nextCode(tx, workspaceId, "HP"),
      originalFee: invitation.feeSnapshot,
      feeUnit: invitation.feeUnit,
      feePolicy: invitation.feePolicy ?? undefined,
      feeChoice: invitation.feeChoice ?? Prisma.DbNull,
      feeReason: invitation.feeReason,
    },
  });
  // Bấm "Vào lớp" là đồng ý vào lớp; giáo viên thêm thì không ghi đồng ý thay.
  if (!input.addedBy)
    await tx.consentRecord.create({
      data: {
        userId,
        invitationId,
        purpose: "CLASS_ENROLMENT",
        policyVersion: M02_POLICY_VERSIONS.classEnrolment,
        status: "GRANTED",
      },
    });
  await tx.seatHold.update({
    where: { id: hold.id },
    data: { status: "CONSUMED", endedAt: lock.now },
  });
  await tx.invitation.update({
    where: { id: invitationId },
    data: {
      status: "ACCEPTED",
      acceptedAt: lock.now,
      userId,
      version: { increment: 1 },
    },
  });
  if (invitation.applicationId)
    await tx.application.updateMany({
      where: { id: invitation.applicationId, status: "INVITED" },
      data: { status: "ENROLLED", version: { increment: 1 } },
    });
  const persons = await workspacePersonCount(tx, workspaceId, lock.now);
  await tx.workspaceUsage.updateMany({
    where: { workspaceId },
    data: { studentCount: persons.count, version: { increment: 1 } },
  });
  await runMembershipHooks({
    tx,
    workspaceId,
    classId,
    membershipId: membership.id,
    reason: "JOINED",
    now: lock.now,
    actorId: input.actorId,
    requestId: input.requestId,
  });
  await record(tx, {
    event: M02_EVENTS.invitationAccepted,
    actorId: input.actorId,
    workspaceId,
    targetType: "Invitation",
    targetId: invitationId,
    requestId: input.requestId,
    dedupeKey: `${M02_EVENTS.invitationAccepted}:${invitationId}`,
    after: {
      membershipId: membership.id,
      studentCode: student.code,
      ...(input.addedBy ? { addedBy: input.addedBy } : {}),
    },
    payload: {
      invitationId,
      membershipId: membership.id,
      classId,
      ...(input.addedBy ? { addedByTeacher: true } : {}),
    },
  });
  return { membershipId: membership.id, studentCode: student.code, classId };
}

/** Nhận lời (8.7, SQ-M02-02): idempotent; mọi lỗi rollback toàn bộ. */
export async function acceptInvitation(
  actor: StudentActor,
  invitationId: string,
  rawInput?: unknown,
) {
  invitationAcceptSchema.parse(rawInput ?? undefined);
  const profile = await db.user.findUnique({
    where: { id: actor.id },
    select: { name: true, phoneE164: true, status: true, role: true },
  });
  if (!profile || profile.role !== "STUDENT")
    throw m02Error("ROLE_NOT_ELIGIBLE");
  if (!profile.name || !profile.phoneE164)
    throw m02Error("PROFILE_INCOMPLETE", undefined, 400);
  const found = await locateMyInvitation(actor, invitationId);
  return m02ContextTransaction(acceptContext(actor, found.workspaceId), (tx) =>
    withCapacityLock(
      tx,
      { workspaceId: found.workspaceId, classIds: [found.classId] },
      (lock) =>
        enrollInLock(tx, lock, {
          invitationId,
          userId: actor.id,
          actorId: actor.id,
          requestId: actor.requestId,
        }),
    ),
  );
}

export async function declineInvitation(
  actor: StudentActor,
  invitationId: string,
  rawInput: unknown,
) {
  const input = invitationDeclineSchema.parse(rawInput ?? {});
  const found = await locateMyInvitation(actor, invitationId);
  return m02ContextTransaction(acceptContext(actor, found.workspaceId), (tx) =>
    withCapacityLock(
      tx,
      { workspaceId: found.workspaceId, classIds: [found.classId] },
      async (lock) => {
        await endPendingInvitation(
          tx,
          lock,
          invitationId,
          {
            status: "DECLINED",
            applicationStatus: "WITHDRAWN",
            reason: input.reason,
          },
          { actorId: actor.id, requestId: actor.requestId },
        );
        await record(tx, {
          event: M02_EVENTS.invitationDeclined,
          actorId: actor.id,
          workspaceId: found.workspaceId,
          targetType: "Invitation",
          targetId: invitationId,
          requestId: actor.requestId,
          reason: input.reason ?? undefined,
          dedupeKey: `${M02_EVENTS.invitationDeclined}:${invitationId}`,
          payload: { invitationId, classId: found.classId },
        });
        return { status: "DECLINED" as const };
      },
    ),
  );
}

// ---------------------------------------------------------------------------
// Học viên: đơn của tôi, lớp của tôi, gửi đơn khi đã đăng nhập
// ---------------------------------------------------------------------------

export async function listMyApplications(actor: StudentActor) {
  return studentTransaction(actor, async (tx) => {
    const rows = await tx.application.findMany({
      where: { userId: actor.id },
      orderBy: { submittedAt: "desc" },
      take: 50,
      include: {
        classroom: {
          select: {
            code: true,
            name: true,
            course: { select: { name: true } },
          },
        },
        formVersion: { select: { config: true } },
        workspace: { select: { name: true } },
      },
    });
    const result = [];
    for (const row of rows) {
      const position =
        row.status === "WAITLISTED"
          ? await m02ContextTransaction(
              {
                role: "SYSTEM",
                workspaceId: row.workspaceId,
                requestId: actor.requestId,
              },
              (system) => waitlistPosition(system, row.workspaceId, row.id),
            )
          : null;
      result.push({
        id: row.id,
        code: row.code,
        status: row.status,
        publicReason: row.publicReason,
        submittedAt: row.submittedAt,
        version: row.version,
        classCode: row.classroom.code,
        className: row.classroom.name,
        courseName: row.classroom.course.name,
        workspaceName: row.workspace.name,
        waitlistPosition: position,
        editable: row.status === "PENDING" || row.status === "WAITLISTED",
        chineseName: row.chineseName,
        level: row.level,
        goals: row.goals,
        experience: row.experience,
        availability: row.availability,
        questions: row.questions,
        customAnswers: row.customAnswers ?? {},
        form:
          admissionFormConfigSchema.safeParse(row.formVersion.config).data ??
          defaultAdmissionFormConfig,
      });
    }
    return result;
  });
}

async function locateMyApplication(actor: StudentActor, applicationId: string) {
  const found = await studentTransaction(actor, (tx) =>
    tx.application.findFirst({
      where: { id: applicationId, userId: actor.id },
    }),
  );
  if (!found) throw new DomainError("NOT_FOUND", undefined, 404);
  return found;
}

export async function updateMyApplication(
  actor: StudentActor,
  applicationId: string,
  rawInput: unknown,
) {
  const found = await locateMyApplication(actor, applicationId);
  await m02ContextTransaction(
    {
      role: "SYSTEM",
      workspaceId: found.workspaceId,
      requestId: actor.requestId,
    },
    (tx) =>
      updateApplicationSupplement(tx, applicationId, rawInput, {
        actorId: actor.id,
        requestId: actor.requestId,
      }),
  );
  return { ok: true };
}

export async function withdrawMyApplication(
  actor: StudentActor,
  applicationId: string,
) {
  const found = await locateMyApplication(actor, applicationId);
  await m02ContextTransaction(
    {
      role: "SYSTEM",
      workspaceId: found.workspaceId,
      requestId: actor.requestId,
    },
    async (tx) =>
      withdrawApplication(tx, found, {
        actorId: actor.id,
        requestId: actor.requestId,
        now: await dbNow(tx),
      }),
  );
  return { status: "WITHDRAWN" as const };
}

export async function listMyClasses(actor: StudentActor) {
  return studentTransaction(actor, async (tx) => {
    const rows = await tx.membership.findMany({
      where: { student: { userId: actor.id } },
      orderBy: { joinedAt: "desc" },
      include: {
        student: { select: { code: true } },
        receivable: {
          select: {
            originalFee: true,
            feeUnit: true,
            feePolicy: true,
            feeChoice: true,
            code: true,
          },
        },
        classroom: {
          select: {
            code: true,
            name: true,
            mode: true,
            location: true,
            expectedStart: true,
            expectedEnd: true,
            timezone: true,
            status: true,
            plannedWeekdays: true,
            plannedStartTime: true,
            plannedEndTime: true,
            plannedSessions: true,
            course: { select: { name: true } },
            workspace: { select: { name: true } },
          },
        },
      },
    });
    return rows.map((row) => ({
      membershipId: row.id,
      status: row.status,
      joinedAt: row.joinedAt,
      studentCode: row.student.code,
      fee: row.receivable?.originalFee ?? null,
      ...(row.receivable
        ? feeTermsView(row.receivable)
        : { feeUnit: null, feePolicy: null, feeChoice: null }),
      receivableCode: row.receivable?.code ?? null,
      classId: row.classId,
      classCode: row.classroom.code,
      className: row.classroom.name,
      classStatus: row.classroom.status,
      courseName: row.classroom.course.name,
      workspaceName: row.classroom.workspace.name,
      mode: row.classroom.mode,
      location: row.classroom.location,
      expectedStart: row.classroom.expectedStart,
      expectedEnd: row.classroom.expectedEnd,
      timezone: row.classroom.timezone,
      plannedWeekdays: row.classroom.plannedWeekdays,
      plannedStartTime: row.classroom.plannedStartTime,
      plannedEndTime: row.classroom.plannedEndTime,
      plannedSessions: row.classroom.plannedSessions,
    }));
  });
}

/** Học viên đã đăng nhập gửi đơn: không cần xác minh email, cấp DK ngay. */
export async function submitStudentApplication(
  actor: StudentActor,
  slug: string,
  classCode: string,
  rawInput: unknown,
) {
  const [resolved] = await db.$queryRaw<
    Array<{ workspaceId: string; classId: string }>
  >`
    SELECT * FROM m02_public_class(${slug}, ${classCode})`;
  if (!resolved) throw new DomainError("CLASS_NOT_FOUND", undefined, 404);
  const user = await db.user.findUniqueOrThrow({
    where: { id: actor.id },
    select: { name: true, email: true, phoneE164: true },
  });
  const input = applicationSubmitSchema.parse({
    ...(rawInput as object),
    name: user.name,
    email: user.email,
    phoneE164:
      (rawInput as { phoneE164?: string } | null)?.phoneE164 ??
      user.phoneE164 ??
      "",
  });
  const { workspaceId, classId } = resolved;
  return m02ContextTransaction(
    { role: "SYSTEM", workspaceId, requestId: actor.requestId },
    (tx) =>
      withCapacityLock(
        tx,
        { workspaceId, classIds: [classId] },
        async (lock) => {
          const classroom = await tx.classroom.findUniqueOrThrow({
            where: { id: classId },
          });
          const effective = effectiveAdmission(
            {
              classStatus: classroom.status,
              workspaceActive: lock.workspace.status === "ACTIVE",
              admissionStatus: classroom.admissionStatus,
              opensAt: classroom.admissionOpensAt,
              closesAt: classroom.admissionClosesAt,
            },
            lock.now,
          );
          const form = await currentFormVersion(tx, workspaceId, classId);
          if (effective !== "OPEN" || !form) throw m02Error("ADMISSION_CLOSED");
          if (form.id !== input.formVersionId)
            throw m02Error("APPLICATION_STATE_INVALID", {
              reason: "FORM_CHANGED",
            });
          const open = await tx.application.findFirst({
            where: {
              workspaceId,
              classId,
              OR: [{ userId: actor.id }, { emailNormalized: input.email }],
              status: { in: [...openApplicationStatuses] },
            },
          });
          if (open)
            return {
              status: open.status,
              code: open.code,
              applicationId: open.id,
            };
          const config =
            admissionFormConfigSchema.safeParse(form.config).data ??
            defaultAdmissionFormConfig;
          const fields = applyFormConfig(config, input);
          const application = await tx.application.create({
            data: {
              workspaceId,
              classId,
              formVersionId: form.id,
              userId: actor.id,
              emailNormalized: input.email,
              name: input.name,
              phoneE164: input.phoneE164,
              ...fields,
              searchText: toSearchText(
                input.name,
                input.email,
                fields.chineseName,
              ),
              privacyVersion: M02_POLICY_VERSIONS.privacy,
              termsAcceptedAt: lock.now,
              marketingConsent: input.marketingConsent,
              locale: input.locale,
              submittedAt: lock.now,
            },
          });
          await tx.applicationRevision.create({
            data: {
              workspaceId,
              applicationId: application.id,
              revision: 1,
              kind: "SUBMITTED",
              payload: jsonObject({
                formVersionId: form.id,
                ...fields,
                birthDate: input.birthDate ?? null,
              }),
              actorId: actor.id,
            },
          });
          await tx.consentRecord.createMany({
            data: [
              {
                userId: actor.id,
                applicationId: application.id,
                purpose: "ADMISSION_TERMS",
                policyVersion: M02_POLICY_VERSIONS.admissionTerms,
                status: "GRANTED",
              },
              {
                userId: actor.id,
                applicationId: application.id,
                purpose: "PRIVACY",
                policyVersion: M02_POLICY_VERSIONS.privacy,
                status: "GRANTED",
              },
              {
                userId: actor.id,
                applicationId: application.id,
                purpose: "MARKETING",
                policyVersion: M02_POLICY_VERSIONS.marketing,
                status: input.marketingConsent ? "GRANTED" : "DENIED",
              },
            ],
          });
          const placed = await placeApplication(tx, lock, application, {
            requestId: actor.requestId,
            actorId: actor.id,
          });
          return { ...placed, applicationId: application.id };
        },
      ),
  );
}
