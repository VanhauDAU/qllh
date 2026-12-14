import { dbNow, teacherTransaction } from "../shared/context";
import {
  DomainError,
  M05_EVENTS,
  classAllows,
  dueIsFuture,
  effectiveDue,
  m05IdSchema,
} from "@qllh/domain";
import {
  cancelResubmitCommand,
  extendDueCommand,
  resubmitCommand,
} from "../../../../domain/src/m05-submissions";
import type { M01Actor } from "../../m01/shared";
import {
  lockAssignment,
  lockTarget,
  m05Error,
  recordM05,
  signalAssignment,
  withM05Errors,
} from "../shared";

type Target = Awaited<ReturnType<typeof lockTarget>>;

function assertEligible(target: Target) {
  if (
    target.revokedAt ||
    target.assignment.status !== "PUBLISHED" ||
    !classAllows("assignments", target.assignment.classroom.status) ||
    !["ACTIVE", "PAUSED"].includes(target.membership.status)
  )
    throw m05Error("TARGET_NOT_ELIGIBLE");
}

export async function extendSubmissionDue(
  actor: M01Actor,
  id: string,
  raw: unknown,
) {
  m05IdSchema.parse(id);
  const input = extendDueCommand.parse(raw);
  const ids = [...new Set(input.targetIds ?? [id])].sort();
  if (!ids.includes(id) || (ids.length > 1 && !input.assignmentId))
    throw m05Error("TARGET_NOT_FOUND");
  return withM05Errors(() =>
    teacherTransaction(actor, { write: true }, async (scope) => {
      const { tx, workspaceId } = scope;
      if (input.assignmentId) await lockAssignment(scope, input.assignmentId);
      const targets: Target[] = [];
      for (const targetId of ids) {
        const target = await lockTarget(scope, targetId);
        if (input.assignmentId && target.assignmentId !== input.assignmentId)
          throw m05Error("TARGET_NOT_FOUND");
        assertEligible(target);
        targets.push(target);
      }
      if (!dueIsFuture(input.dueAt, await dbNow(tx)))
        throw m05Error("DUE_IN_PAST");
      const assignment = targets[0]!.assignment;
      const changedIds: string[] = [];
      for (const target of targets) {
        if (target.individualDueAt?.getTime() === input.dueAt.getTime())
          continue;
        const previous = effectiveDue(target, assignment, null);
        const updated = await tx.assignmentTarget.update({
          where: { id: target.id, workspaceId },
          data: { individualDueAt: input.dueAt, version: { increment: 1 } },
          select: { version: true },
        });
        await tx.assignmentDueChange.create({
          data: {
            workspaceId,
            targetId: target.id,
            assignmentId: assignment.id,
            kind: "INDIVIDUAL",
            fromDueAt: previous,
            toDueAt: input.dueAt,
            reason: input.reason,
            actorId: actor.id,
          },
        });
        await recordM05(tx, {
          event: M05_EVENTS.dueChanged,
          actorId: actor.id,
          workspaceId,
          requestId: actor.requestId,
          targetType: "AssignmentTarget",
          targetId: target.id,
          reason: input.reason,
          before: { dueAt: previous?.toISOString() ?? null },
          after: { dueAt: input.dueAt.toISOString() },
          outbox: {
            dedupeKey: `${target.id}:${updated.version}`,
            payload: {
              classId: assignment.classId,
              assignmentId: assignment.id,
              targetIds: [target.id],
              dueAt: input.dueAt.toISOString(),
            },
          },
        });
        changedIds.push(target.id);
      }
      if (changedIds.length)
        await signalAssignment(tx, assignment.id, "assignments_changed");
      return { targetIds: changedIds, dueAt: input.dueAt.toISOString() };
    }),
  );
}

export async function requestSubmissionAgain(
  actor: M01Actor,
  id: string,
  raw: unknown,
) {
  m05IdSchema.parse(id);
  const input = resubmitCommand.parse(raw);
  return withM05Errors(() =>
    teacherTransaction(actor, { write: true }, async (scope) => {
      const { tx, workspaceId } = scope;
      const target = await lockTarget(scope, id);
      assertEligible(target);
      if (target.resubmits.length) throw m05Error("RESUBMIT_EXISTS");
      const current = target.submission?.currentAttempt;
      if (!current) throw m05Error("SUBMISSION_NOT_FOUND");
      const now = await dbNow(tx);
      if (!dueIsFuture(input.dueAt, now)) throw m05Error("DUE_IN_PAST");
      if (current.state === "SUBMITTED") {
        await tx.submissionAttempt.updateMany({
          where: { id: current.id, workspaceId, state: "SUBMITTED" },
          data: { state: "RETAINED", version: { increment: 1 } },
        });
      }
      const request = await tx.resubmitRequest.create({
        data: {
          workspaceId,
          targetId: id,
          previousAttemptId: current.id,
          dueAt: input.dueAt,
          reason: input.reason,
          createdById: actor.id,
        },
        select: { id: true },
      });
      await tx.assignmentDueChange.create({
        data: {
          workspaceId,
          assignmentId: target.assignmentId,
          targetId: id,
          resubmitRequestId: request.id,
          kind: "RESUBMIT",
          fromDueAt: effectiveDue(target, target.assignment, null),
          toDueAt: input.dueAt,
          reason: input.reason,
          actorId: actor.id,
        },
      });
      await recordM05(tx, {
        event: M05_EVENTS.resubmitRequested,
        actorId: actor.id,
        workspaceId,
        requestId: actor.requestId,
        targetType: "AssignmentTarget",
        targetId: id,
        after: {
          previousAttemptId: current.id,
          resubmitRequestId: request.id,
          dueAt: input.dueAt?.toISOString() ?? null,
        },
        outbox: {
          dedupeKey: request.id,
          payload: {
            classId: target.assignment.classId,
            assignmentId: target.assignmentId,
            targetId: id,
            resubmitRequestId: request.id,
          },
        },
      });
      await signalAssignment(tx, target.assignmentId, "assignments_changed");
      await signalAssignment(tx, target.assignmentId, "grading_changed");
      return { resubmitRequestId: request.id };
    }),
  );
}

export async function cancelSubmissionAgain(
  actor: M01Actor,
  id: string,
  raw: unknown,
) {
  m05IdSchema.parse(id);
  const input = cancelResubmitCommand.parse(raw);
  return withM05Errors(() =>
    teacherTransaction(actor, { write: true }, async (scope) => {
      const { tx, workspaceId } = scope;
      const target = await lockTarget(scope, id);
      const request = target.resubmits.find(
        (item) => item.id === input.resubmitRequestId,
      );
      if (!request) throw m05Error("RESUBMIT_NOT_OPEN");
      await tx.resubmitRequest.update({
        where: { id: request.id, workspaceId },
        data: { status: "CANCELLED", resolvedAt: await dbNow(tx) },
      });
      await recordM05(tx, {
        event: M05_EVENTS.resubmitCancelled,
        actorId: actor.id,
        workspaceId,
        requestId: actor.requestId,
        targetType: "AssignmentTarget",
        targetId: id,
        after: { resubmitRequestId: request.id, status: "CANCELLED" },
      });
      await signalAssignment(tx, target.assignmentId, "assignments_changed");
      await signalAssignment(tx, target.assignmentId, "grading_changed");
      return { resubmitRequestId: request.id };
    }),
  );
}

export async function readTargetSubmission(actor: M01Actor, id: string) {
  m05IdSchema.parse(id);
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const target = await tx.assignmentTarget.findFirst({
        where: { workspaceId, id, assignment: { trashedAt: null } },
        select: {
          assignmentId: true,
          resubmits: {
            where: { status: "OPEN" },
            select: { id: true, reason: true, dueAt: true },
          },
          submission: {
            select: {
              code: true,
              currentAttemptId: true,
              attempts: {
                where: { state: { not: "DRAFT" } },
                orderBy: { number: "desc" },
                select: {
                  id: true,
                  number: true,
                  state: true,
                  revisionId: true,
                  text: true,
                  links: true,
                  submittedAt: true,
                  late: true,
                  files: {
                    orderBy: { position: "asc" },
                    select: {
                      id: true,
                      asset: {
                        select: {
                          id: true,
                          originalName: true,
                          extension: true,
                          formatGroup: true,
                          status: true,
                          bytes: true,
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      });
      if (!target) throw m05Error("TARGET_NOT_FOUND");
      return target;
    },
  );
}

export async function readTeacherSubmissionFile(
  actor: M01Actor,
  attemptId: string,
  fileId: string,
) {
  m05IdSchema.parse(attemptId);
  m05IdSchema.parse(fileId);
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const file = await tx.submissionFile.findFirst({
        where: {
          workspaceId,
          id: fileId,
          attemptId,
          attempt: {
            state: { not: "DRAFT" },
            submission: { target: { assignment: { trashedAt: null } } },
          },
        },
        select: { assetId: true },
      });
      if (!file) throw new DomainError("FILE_NOT_FOUND", undefined, 404);
      return file.assetId;
    },
  );
}
