import { createId } from "../../m01/shared";
import { recordM05 } from "../shared/events";
import { signalAssignment } from "../shared/signals";
/**
 * Thông báo web cho sự kiện outbox M05 (thiết kế 12.7). Không có email nào:
 * M05 chỉ báo trong ứng dụng (N22, GRADING-020).
 *
 * Người nhận và trạng thái đọc lại lúc gửi: bài đã thu hồi, học viên đã rời lớp,
 * yêu cầu nộp lại đã hủy, workspace bị khóa thì không báo. Tham số chỉ có lớp,
 * mã bài và số đếm — không điểm, nhận xét hay tên học viên khác.
 */
import type { Prisma } from "@qllh/database";
import { M05_EVENTS, type M05Event } from "@qllh/domain";
import {
  payloadOf,
  str,
  strings,
  workspaceOwner,
  type OutboxLike,
} from "../../m03/worker/common";
import {
  m05SystemWorkspaceTransaction,
  workspaceIsActive,
} from "../shared/context";
import { notifyM05, type M05NotificationKind } from "./notify";

type Tx = Prisma.TransactionClient;
type Context = {
  tx: Tx;
  event: OutboxLike;
  payload: Record<string, unknown>;
  workspaceId: string;
};

/** Gộp "học viên nộp bài" của một bài trong 10 phút (12.7). */
export const SUBMISSION_GROUP_MS = 10 * 60_000;

async function assignmentOf({ tx, workspaceId, payload }: Context) {
  return tx.assignment.findFirst({
    where: { id: str(payload.assignmentId), workspaceId, trashedAt: null },
    select: { id: true, classId: true, code: true, status: true },
  });
}

/**
 * Tài khoản còn hoạt động của học viên được giao. `learning`: chỉ người đang học
 * (mọi thông báo về việc phải làm); kết quả thì người đã rời lớp vẫn nhận.
 */
async function targetStudents(
  { tx, workspaceId }: Context,
  targetIds: readonly string[],
  where: Prisma.AssignmentTargetWhereInput = {},
  learning = true,
) {
  if (!targetIds.length) return [];
  const rows = await tx.assignmentTarget.findMany({
    where: {
      workspaceId,
      id: { in: [...targetIds] },
      revokedAt: null,
      ...where,
      ...(learning ? { membership: { status: "ACTIVE" } } : {}),
    },
    select: {
      membership: {
        select: {
          student: {
            select: { user: { select: { id: true, status: true } } },
          },
        },
      },
    },
  });
  return rows.flatMap(({ membership }) =>
    membership.student.user?.status === "ACTIVE"
      ? [membership.student.user.id]
      : [],
  );
}

async function send(
  ctx: Context,
  input: {
    kind: M05NotificationKind;
    userIds: readonly string[];
    assignment: { id: string; classId: string; code: string };
  },
) {
  return notifyM05(ctx.tx, {
    workspaceId: ctx.workspaceId,
    kind: input.kind,
    targetType: "Assignment",
    targetId: input.assignment.id,
    params: {
      classId: input.assignment.classId,
      code: input.assignment.code,
    },
    recipients: input.userIds.map((userId) => ({
      userId,
      eventId: ctx.event.id,
    })),
  });
}

/** Thông báo về bài đang mở: chỉ gửi khi bài còn nhận bài. */
async function openAssignment(
  ctx: Context,
  kind: M05NotificationKind,
  where?: Prisma.AssignmentTargetWhereInput,
) {
  const assignment = await assignmentOf(ctx);
  if (assignment?.status !== "PUBLISHED") return 0;
  return send(ctx, {
    kind,
    assignment,
    userIds: await targetStudents(ctx, strings(ctx.payload.targetIds), where),
  });
}

/** Vào lớp hoặc quay lại: nhận nhiều bài một lúc, chỉ báo một lần. */
async function joined(ctx: Context) {
  const { tx, workspaceId, payload } = ctx;
  const membershipId = str(payload.membershipId);
  const targetIds = strings(payload.targetIds);
  const targets = await tx.assignmentTarget.findMany({
    where: {
      workspaceId,
      membershipId,
      id: { in: targetIds },
      revokedAt: null,
      assignment: { status: "PUBLISHED", trashedAt: null },
    },
    select: {
      id: true,
      assignment: { select: { id: true, classId: true, code: true } },
    },
  });
  if (!targets.length) return 0;
  const userIds = await targetStudents(ctx, [targets[0]!.id]);
  if (targets.length === 1)
    return send(ctx, {
      kind: "assignment_published",
      assignment: targets[0]!.assignment,
      userIds,
    });
  return notifyM05(tx, {
    workspaceId,
    kind: "assignment_published",
    targetType: "Membership",
    targetId: membershipId,
    params: { classId: str(payload.classId), count: targets.length },
    recipients: userIds.map((userId) => ({ userId, eventId: ctx.event.id })),
  });
}

async function withdrawn(ctx: Context) {
  const assignment = await assignmentOf(ctx);
  if (assignment?.status !== "WITHDRAWN") return 0;
  return send(ctx, {
    kind: "assignment_withdrawn",
    assignment,
    userIds: await targetStudents(ctx, strings(ctx.payload.targetIds)),
  });
}

async function resubmitRequested(ctx: Context) {
  const assignment = await assignmentOf(ctx);
  if (assignment?.status !== "PUBLISHED") return 0;
  return send(ctx, {
    kind: "submission_resubmit_requested",
    assignment,
    userIds: await targetStudents(ctx, [str(ctx.payload.targetId)], {
      resubmits: {
        some: { id: str(ctx.payload.resubmitRequestId), status: "OPEN" },
      },
    }),
  });
}

/** Kết quả: gửi cả người đã rời lớp, vì họ vẫn xem được kết quả của mình. */
async function result(ctx: Context, kind: M05NotificationKind) {
  const assignment = await assignmentOf(ctx);
  if (!assignment) return 0;
  return send(ctx, {
    kind,
    assignment,
    userIds: await targetStudents(ctx, [str(ctx.payload.targetId)], {}, false),
  });
}

async function submissionReceived(ctx: Context) {
  const { tx, workspaceId, payload } = ctx;
  const assignment = await assignmentOf(ctx);
  const attempt = await tx.submissionAttempt.findFirst({
    where: {
      id: str(payload.attemptId),
      workspaceId,
      state: { not: "DRAFT" },
    },
    select: { submittedAt: true },
  });
  const teacher = await workspaceOwner(tx, workspaceId);
  if (!assignment || !attempt?.submittedAt || !teacher) return 0;
  const slot = Math.floor(attempt.submittedAt.getTime() / SUBMISSION_GROUP_MS);
  // Đếm lại thay vì cộng dồn: chạy lại cùng sự kiện không làm số tăng.
  const count = await tx.submission.count({
    where: {
      workspaceId,
      target: { assignmentId: assignment.id },
      attempts: {
        some: {
          submittedAt: {
            gte: new Date(slot * SUBMISSION_GROUP_MS),
            lt: new Date((slot + 1) * SUBMISSION_GROUP_MS),
          },
        },
      },
    },
  });
  const eventId = `m05-submissions:${assignment.id}:${slot}`;
  const params = {
    classId: assignment.classId,
    code: assignment.code,
    count,
  };
  const kind = "submission_received" as const;
  const created = await notifyM05(tx, {
    workspaceId,
    kind,
    targetType: "Assignment",
    targetId: assignment.id,
    params,
    recipients: [{ userId: teacher.userId, eventId }],
  });
  if (created) return created;
  const shown = await tx.notification.findFirst({
    where: { outboxEventId: eventId, userId: teacher.userId, kind },
    select: { id: true, params: true },
  });
  if (shown && Number((shown.params as { count?: number })?.count ?? 0) < count)
    await tx.notification.update({
      where: { id: shown.id },
      data: { params, readAt: null },
    });
  return 0;
}

async function disputeOpened(ctx: Context) {
  const { tx, workspaceId, payload } = ctx;
  const assignment = await assignmentOf(ctx);
  const teacher = await workspaceOwner(tx, workspaceId);
  if (!assignment || !teacher) return 0;
  // Worker không đọc được bản chấm: sự kiện thiếu lần nộp thì mở lần hiện hành.
  const attemptId =
    str(payload.attemptId) ||
    (
      await tx.submission.findFirst({
        where: { workspaceId, targetId: str(payload.targetId) },
        select: { currentAttemptId: true },
      })
    )?.currentAttemptId;
  if (!attemptId) return 0;
  return notifyM05(tx, {
    workspaceId,
    kind: "grade_dispute_opened",
    targetType: "SubmissionAttempt",
    targetId: attemptId,
    params: { classId: assignment.classId, code: assignment.code },
    recipients: [{ userId: teacher.userId, eventId: ctx.event.id }],
  });
}

async function publishFailed(ctx: Context) {
  const assignment = await assignmentOf(ctx);
  const teacher = await workspaceOwner(ctx.tx, ctx.workspaceId);
  if (assignment?.status !== "DRAFT" || !teacher) return 0;
  const releaseId = str(ctx.payload.releaseId);
  if (releaseId) {
    const current = await ctx.tx.assignment.findFirst({
      where: { id: assignment.id, workspaceId: ctx.workspaceId },
      select: { publishFailedAt: true },
    });
    if (
      !current?.publishFailedAt ||
      !(await ctx.tx.assignmentRelease.count({
        where: {
          id: releaseId,
          workspaceId: ctx.workspaceId,
          finishedAt: current.publishFailedAt,
          status: { in: ["FAILED", "CANCELLED"] },
        },
      }))
    )
      return 0;
  }
  return send(ctx, {
    kind: "assignment_publish_failed",
    assignment,
    userIds: [teacher.userId],
  });
}

const HANDLERS: Partial<Record<M05Event, (ctx: Context) => Promise<number>>> = {
  [M05_EVENTS.assignmentPublished]: async (ctx) =>
    ctx.payload.notify === false
      ? 0
      : openAssignment(ctx, "assignment_published"),
  [M05_EVENTS.targetsAssigned]: (ctx) =>
    ctx.payload.membershipId
      ? joined(ctx)
      : openAssignment(ctx, "assignment_published"),
  [M05_EVENTS.dueChanged]: (ctx) =>
    openAssignment(ctx, "assignment_due_changed"),
  [M05_EVENTS.assignmentReopened]: (ctx) =>
    openAssignment(ctx, "assignment_due_changed"),
  [M05_EVENTS.assignmentRevised]: async (ctx) =>
    ctx.payload.changeKind === "MAJOR"
      ? openAssignment(ctx, "assignment_changed")
      : 0,
  [M05_EVENTS.assignmentWithdrawn]: withdrawn,
  [M05_EVENTS.assignmentPublishFailed]: publishFailed,
  [M05_EVENTS.submissionSubmitted]: async (ctx) => {
    const attemptId = str(ctx.payload.attemptId);
    if (attemptId) {
      const [returned] = await ctx.tx.$queryRaw<
        Array<{
          gradeId: string;
          targetId: string;
          assignmentId: string;
          classId: string;
        }>
      >`SELECT * FROM m05_quiz_auto_return(${attemptId}, ${createId()})`;
      if (returned) {
        await recordM05(ctx.tx, {
          event: M05_EVENTS.gradeReturned,
          actorId: null,
          workspaceId: ctx.workspaceId,
          requestId: `outbox:${ctx.event.id}`,
          targetType: "GradeRevision",
          targetId: returned.gradeId,
          outbox: {
            dedupeKey: returned.gradeId,
            payload: {
              ...returned,
              gradeRevisionId: returned.gradeId,
              attemptId,
            },
          },
        });
        await signalAssignment(
          ctx.tx,
          returned.assignmentId,
          "grading_changed",
        );
      }
    }
    return submissionReceived(ctx);
  },
  [M05_EVENTS.resubmitRequested]: resubmitRequested,
  [M05_EVENTS.gradeReturned]: (ctx) => result(ctx, "grade_returned"),
  [M05_EVENTS.gradeCorrected]: (ctx) => result(ctx, "grade_corrected"),
  [M05_EVENTS.disputeOpened]: disputeOpened,
  [M05_EVENTS.disputeResolved]: (ctx) => result(ctx, "grade_dispute_resolved"),
};

/** Thông báo của một sự kiện M05; trả số thông báo mới tạo. */
export async function m05NotificationsForOutbox(
  event: OutboxLike,
): Promise<number> {
  const handler = HANDLERS[event.type as M05Event];
  const payload = payloadOf(event);
  const workspaceId = str(payload.workspaceId);
  if (!handler || !workspaceId) return 0;
  return m05SystemWorkspaceTransaction(
    workspaceId,
    `outbox:${event.id}`,
    async (tx) =>
      (await workspaceIsActive(tx, workspaceId))
        ? handler({ tx, event, payload, workspaceId })
        : 0,
  );
}
