/**
 * Học viên được giao bài (thiết kế 5.3, 8.3, 8.8): danh sách kèm trạng thái nộp,
 * giao thêm riêng từng người, thu hồi khỏi một người. Gia hạn và yêu cầu nộp lại
 * thuộc `submissions/`.
 */
import type { Prisma } from "@qllh/database";
import {
  assignmentAddTargetsSchema,
  assignmentRevokeTargetSchema,
  dueIsFuture,
  effectiveDue,
  M05_EVENTS,
  officialGrade,
  submissionLabel,
} from "@qllh/domain";
import { createId } from "../../m01/shared";
import type { M02Actor } from "../../m02/shared";
import {
  dbNow,
  lockAssignment,
  lockTarget,
  teacherTransaction,
} from "../shared/context";
import { m05Error, withM05Errors } from "../shared/errors";
import { recordM05 } from "../shared/events";
import { signalAssignment } from "../shared/signals";
import { assertClassOpen, memberDto, memberSelect, type Scope } from "./common";

const gradeSelect = {
  id: true,
  number: true,
  state: true,
  mode: true,
  score: true,
  maxScore: true,
  passed: true,
  disputes: { where: { status: "PENDING" }, select: { id: true } },
} satisfies Prisma.GradeRevisionSelect;

const targetInclude = {
  membership: { select: memberSelect },
  assignment: { select: { status: true, dueAt: true, allowLate: true } },
  resubmits: { where: { status: "OPEN" }, select: { id: true, dueAt: true } },
  submission: {
    select: {
      code: true,
      currentAttemptId: true,
      replacementCount: true,
      attempts: {
        // Nháp của học viên không bao giờ tới giáo viên.
        where: { state: { not: "DRAFT" } },
        select: {
          id: true,
          number: true,
          state: true,
          submittedAt: true,
          late: true,
          grades: { select: gradeSelect },
        },
      },
    },
  },
} satisfies Prisma.AssignmentTargetInclude;

function targetDto(
  row: Prisma.AssignmentTargetGetPayload<{ include: typeof targetInclude }>,
  now: Date,
) {
  const openResubmit = row.resubmits[0] ?? null;
  const attempts = row.submission?.attempts ?? [];
  const current =
    attempts.find((item) => item.id === row.submission?.currentAttemptId) ??
    null;
  // Đang chờ nộp lại: lần hiện hành chỉ được giữ, chưa tính là đã nộp.
  const submittedInTurn = current !== null && openResubmit === null;
  const returned =
    current?.grades.some((grade) => grade.state === "RETURNED") ?? false;
  const official = officialGrade(attempts);
  return {
    id: row.id,
    student: memberDto(row.membership),
    source: row.source,
    assignedAt: row.assignedAt,
    revokedAt: row.revokedAt,
    individualDueAt: row.individualDueAt,
    dueAt: effectiveDue(row, row.assignment, openResubmit),
    label: submissionLabel(
      {
        assignment: row.assignment,
        target: row,
        openResubmit,
        submittedInTurn,
        late: current?.late ?? false,
        returned,
      },
      now,
    ),
    attemptId: current?.id ?? null,
    submittedAt: current?.submittedAt ?? null,
    late: current?.late ?? false,
    /** Cần chấm: đã nộp trong lượt này mà chưa trả kết quả. */
    needsGrading: submittedInTurn && !returned,
    hasGradeDraft:
      current?.grades.some((grade) => grade.state === "DRAFT") ?? false,
    disputePending: attempts.some((item) =>
      item.grades.some((grade) => grade.disputes.length > 0),
    ),
    grade: official
      ? {
          mode: official.mode,
          score: official.score === null ? null : Number(official.score),
          maxScore:
            official.maxScore === null ? null : Number(official.maxScore),
          passed: official.passed,
        }
      : null,
  };
}
export type AssignmentTargetRow = ReturnType<typeof targetDto>;

export async function readTargets(
  { tx, workspaceId }: Scope,
  assignmentId: string,
  now: Date,
) {
  const rows = await tx.assignmentTarget.findMany({
    where: { workspaceId, assignmentId },
    include: targetInclude,
  });
  return rows
    .map((row) => targetDto(row, now))
    .sort((a, b) => a.student.name.localeCompare(b.student.name, "vi"));
}

/** Mọi học viên của bài; một lớp tối đa vài trăm người nên không phân trang. */
export async function listAssignmentTargets(
  actor: M02Actor,
  assignmentId: string,
) {
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const assignment = await tx.assignment.findFirst({
        where: { id: assignmentId, workspaceId, trashedAt: null },
        select: { id: true },
      });
      if (!assignment) throw m05Error("ASSIGNMENT_NOT_FOUND");
      return {
        items: await readTargets(
          { tx, workspaceId },
          assignment.id,
          await dbNow(tx),
        ),
      };
    },
  );
}

/** Học viên của lớp chưa được giao bài (gồm người đã bị thu hồi). */
export async function listAssignableMembers(
  actor: M02Actor,
  assignmentId: string,
) {
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const assignment = await tx.assignment.findFirst({
        where: { id: assignmentId, workspaceId, trashedAt: null },
        select: { id: true, classId: true },
      });
      if (!assignment) throw m05Error("ASSIGNMENT_NOT_FOUND");
      const members = await tx.membership.findMany({
        where: {
          workspaceId,
          classId: assignment.classId,
          status: { in: ["ACTIVE", "PAUSED"] },
          assignmentTargets: {
            none: { assignmentId: assignment.id, revokedAt: null },
          },
        },
        select: memberSelect,
      });
      return {
        items: members
          .map(memberDto)
          .sort((a, b) => a.name.localeCompare(b.name, "vi")),
      };
    },
  );
}

/**
 * Giao thêm cho từng người (ASSIGNMENT-014): người vào sau khi hết hạn, học bù,
 * hoặc giao lại cho người đã bị thu hồi. Hạn chung đã qua thì phải có hạn riêng.
 */
export async function addAssignmentTargets(
  actor: M02Actor,
  assignmentId: string,
  rawInput: unknown,
) {
  const input = assignmentAddTargetsSchema.parse(rawInput);
  return withM05Errors(() =>
    teacherTransaction(actor, { write: true }, async ({ tx, workspaceId }) => {
      const row = await lockAssignment({ tx, workspaceId }, assignmentId);
      assertClassOpen(row.classroom.status);
      if (row.status !== "PUBLISHED") throw m05Error("ASSIGNMENT_NOT_OPEN");
      const now = await dbNow(tx);
      if (!dueIsFuture(input.dueAt ?? row.dueAt, now))
        throw m05Error("DUE_IN_PAST");
      const members = await tx.membership.findMany({
        where: {
          workspaceId,
          classId: row.classId,
          id: { in: input.membershipIds },
          status: "ACTIVE",
        },
        select: { id: true },
      });
      if (members.length !== input.membershipIds.length)
        throw m05Error("TARGET_NOT_ELIGIBLE", {
          membershipIds: input.membershipIds.filter(
            (id) => !members.some((member) => member.id === id),
          ),
        });
      const existing = new Map(
        (
          await tx.assignmentTarget.findMany({
            where: {
              workspaceId,
              assignmentId: row.id,
              membershipId: { in: input.membershipIds },
            },
            select: { id: true, membershipId: true, revokedAt: true },
          })
        ).map((target) => [target.membershipId, target]),
      );
      const targetIds: string[] = [];
      for (const membershipId of input.membershipIds) {
        const current = existing.get(membershipId);
        // Đã được giao (tự giao lúc vào lớp, hoặc bấm hai lần): giữ nguyên.
        if (current && !current.revokedAt) continue;
        if (current)
          await tx.assignmentTarget.update({
            where: { id: current.id },
            data: {
              revokedAt: null,
              revokeReason: null,
              individualDueAt: input.dueAt,
              assignedAt: now,
              version: { increment: 1 },
            },
          });
        const id = current?.id ?? createId();
        if (!current)
          await tx.assignmentTarget.create({
            data: {
              id,
              workspaceId,
              assignmentId: row.id,
              membershipId,
              source: "INDIVIDUAL",
              assignedAt: now,
              individualDueAt: input.dueAt,
            },
          });
        targetIds.push(id);
      }
      if (!targetIds.length) return { assigned: 0 };
      await recordM05(tx, {
        event: M05_EVENTS.targetsAssigned,
        actorId: actor.id,
        workspaceId,
        requestId: actor.requestId,
        targetType: "Assignment",
        targetId: row.id,
        after: {
          count: targetIds.length,
          dueAt: input.dueAt?.toISOString() ?? null,
        },
        outbox: {
          dedupeKey: `${row.id}:${createId()}`,
          payload: {
            classId: row.classId,
            assignmentId: row.id,
            targetIds,
          },
        },
      });
      await signalAssignment(tx, row.id, "assignments_changed");
      return { assigned: targetIds.length };
    }),
  );
}

/** Thu hồi bài khỏi một người; bài nộp và kết quả của họ được giữ lại. */
export async function revokeAssignmentTarget(
  actor: M02Actor,
  assignmentId: string,
  targetId: string,
  rawInput: unknown,
) {
  const input = assignmentRevokeTargetSchema.parse(rawInput ?? {});
  return withM05Errors(() =>
    teacherTransaction(actor, { write: true }, async ({ tx, workspaceId }) => {
      const target = await lockTarget({ tx, workspaceId }, targetId);
      if (target.assignmentId !== assignmentId)
        throw m05Error("TARGET_NOT_FOUND");
      if (target.assignment.status === "WITHDRAWN")
        throw m05Error("ASSIGNMENT_STATE_INVALID");
      if (target.revokedAt) return { id: target.id };
      // Báo trước khi thu hồi: sau đó học viên không còn trong danh sách nhận.
      await signalAssignment(tx, assignmentId, "assignments_changed");
      await tx.assignmentTarget.update({
        where: { id: target.id },
        data: {
          revokedAt: await dbNow(tx),
          revokeReason: input.reason || null,
          version: { increment: 1 },
        },
      });
      await recordM05(tx, {
        event: M05_EVENTS.targetRevoked,
        actorId: actor.id,
        workspaceId,
        requestId: actor.requestId,
        targetType: "AssignmentTarget",
        targetId: target.id,
        ...(input.reason ? { reason: input.reason } : {}),
        before: {
          assignmentId,
          submitted: Boolean(target.submission?.currentAttemptId),
        },
      });
      return { id: target.id };
    }),
  );
}
