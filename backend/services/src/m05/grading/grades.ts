import { withIdempotency } from "../../m01/idempotency";
import {
  teacherTransaction,
  dbNow,
  type TeacherScope,
} from "../shared/context";
import {
  DomainError,
  M05_EVENTS,
  classAllows,
  validateGrade,
  m05IdSchema,
} from "@qllh/domain";
import type { M01Actor } from "../../m01/shared";
import { m04Error } from "../../m04/shared";
import {
  gradeDraft,
  privateNote,
  gradeReturn,
  bulkReturn,
  reviewResponse,
} from "../../../../domain/src/m05-grading";
import {
  lockTarget,
  readM05Settings,
  recordM05,
  signalAssignment,
  m05Error,
  withM05Errors,
} from "../shared";

export function assertGrading(status: string) {
  if (!classAllows("grading", status))
    throw new DomainError("CLASS_STATE_INVALID", undefined, 409);
}
async function lockAttempt(scope: TeacherScope, id: string) {
  const { tx, workspaceId } = scope;
  const ref = await tx.submissionAttempt.findFirst({
    where: { id, workspaceId, state: { not: "DRAFT" } },
    select: { submission: { select: { targetId: true } } },
  });
  if (!ref) throw m05Error("SUBMISSION_NOT_FOUND");
  const target = await lockTarget(scope, ref.submission.targetId);
  assertGrading(target.assignment.classroom.status);
  const attempt = await tx.submissionAttempt.findFirstOrThrow({
    where: { workspaceId, id },
    include: { revision: { select: { gradeMode: true, maxScore: true } } },
  });
  return { attempt, target };
}
function stale(): never {
  throw m05Error("GRADE_DRAFT_STALE");
}
export function saveGrade(actor: M01Actor, id: string, raw: unknown) {
  const input = gradeDraft.parse(raw);
  return withM05Errors(() =>
    teacherTransaction(actor, { write: true }, async (scope) => {
      const { tx, workspaceId } = scope;
      const { attempt, target } = await lockAttempt(scope, id);
      const config = {
        mode: attempt.revision.gradeMode,
        maxScore: attempt.revision.maxScore,
      };
      const limit = (await readM05Settings(tx, ["grading.feedback_max_chars"]))[
        "grading.feedback_max_chars"
      ];
      if (input.feedback.length > limit)
        throw m05Error("SUBMISSION_LIMIT", { kind: "TEXT", limit });
      const problem = validateGrade(config, input, { complete: false });
      if (problem) throw m05Error(problem.code, { ...problem });
      const last = await tx.gradeRevision.findFirst({
        where: { workspaceId, attemptId: id },
        orderBy: { number: "desc" },
      });
      const fields = {
        score: input.score,
        passed: input.passed,
        feedback: input.feedback,
        graderId: actor.id,
      };
      if (
        last
          ? last.state !== "DRAFT" ||
            input.gradeId !== last.id ||
            input.expectedVersion !== last.version
          : input.gradeId !== null || input.expectedVersion !== 0
      )
        stale();
      const draft = last
        ? await tx.gradeRevision.update({
            where: { id: last.id },
            data: { ...fields, version: { increment: 1 } },
          })
        : await tx.gradeRevision.create({
            data: {
              workspaceId,
              attemptId: id,
              number: 1,
              ...fields,
              ...config,
              version: 1,
            },
          });
      await signalAssignment(tx, target.assignmentId, "grading_changed", {
        teacherOnly: true,
      });
      return { id: draft.id, version: draft.version };
    }),
  );
}
export function saveNote(actor: M01Actor, id: string, raw: unknown) {
  const input = privateNote.parse(raw);
  return withM05Errors(() =>
    teacherTransaction(actor, { write: true }, async (scope) => {
      const { tx, workspaceId } = scope;
      const { target } = await lockAttempt(scope, id);
      const previous = await tx.gradePrivateNote.findUnique({
        where: { attemptId: id },
      });
      if ((previous?.version ?? 0) !== input.expectedVersion) stale();
      const data = { body: input.body, updatedById: actor.id };
      const note = await tx.gradePrivateNote.upsert({
        where: { attemptId: id },
        create: { workspaceId, attemptId: id, ...data, version: 1 },
        update: { ...data, version: { increment: 1 } },
      });
      await signalAssignment(tx, target.assignmentId, "grading_changed", {
        teacherOnly: true,
      });
      return { version: note.version };
    }),
  );
}
async function lockedGrade(scope: TeacherScope, id: string) {
  const { tx, workspaceId } = scope;
  const found = await tx.gradeRevision.findFirst({
    where: { workspaceId, id },
    select: { attemptId: true },
  });
  if (!found) throw m05Error("GRADE_NOT_FOUND");
  const { target } = await lockAttempt(scope, found.attemptId);
  // Upload reservation and return must observe the same attachment set.
  await tx.$queryRaw`SELECT 1 FROM "GradeRevision" WHERE id=${id} AND "workspaceId"=${workspaceId} FOR UPDATE`;
  const grade = await tx.gradeRevision.findFirstOrThrow({
    where: { workspaceId, id },
    include: {
      attachments: {
        select: {
          assetId: true,
          position: true,
          asset: { select: { status: true } },
        },
      },
    },
  });
  return { grade, target };
}
export function correctGrade(actor: M01Actor, id: string) {
  return withM05Errors(() =>
    teacherTransaction(actor, { write: true }, async (scope) => {
      const { tx, workspaceId } = scope;
      const { grade, target } = await lockedGrade(scope, id);
      const last = await tx.gradeRevision.findFirst({
        where: { workspaceId, attemptId: grade.attemptId },
        orderBy: { number: "desc" },
      });
      if (grade.state !== "RETURNED" || last?.id !== id) stale();
      const { attemptId, mode, maxScore, score, passed, feedback } = grade;
      const draft = await tx.gradeRevision.create({
        data: {
          workspaceId,
          attemptId,
          mode,
          maxScore,
          score,
          passed,
          feedback,
          number: grade.number + 1,
          graderId: actor.id,
        },
      });
      await tx.gradeAttachment.createMany({
        data: grade.attachments.map(({ assetId, position }) => ({
          workspaceId,
          gradeRevisionId: draft.id,
          assetId,
          position,
        })),
      });
      await signalAssignment(tx, target.assignmentId, "grading_changed", {
        teacherOnly: true,
      });
      return { id: draft.id, version: draft.version };
    }),
  );
}
async function publishGrade(
  scope: TeacherScope,
  actor: M01Actor,
  id: string,
  raw: unknown,
) {
  const input = gradeReturn.parse(raw);
  const { tx, workspaceId } = scope;
  const { grade, target } = await lockedGrade(scope, id);
  if (grade.state !== "DRAFT") throw m05Error("GRADE_ALREADY_RETURNED");
  if (grade.version !== input.expectedVersion) stale();
  if (
    target.submission?.currentAttemptId !== grade.attemptId &&
    grade.number === 1
  )
    stale();
  const problem = validateGrade(grade, grade, { complete: true });
  if (problem) throw m05Error(problem.code, { ...problem });
  if (grade.attachments.some((f) => f.asset.status !== "READY"))
    throw m04Error("OBJECT_NOT_READY");
  if (grade.number > 1 && !input.changeReason)
    throw m05Error("CHANGE_REASON_REQUIRED");
  const previous = await tx.gradeRevision.findFirst({
    where: { workspaceId, attemptId: grade.attemptId, state: "RETURNED" },
    orderBy: { number: "desc" },
    select: { id: true, mode: true, score: true, maxScore: true, passed: true },
  });
  const now = await dbNow(tx);
  await tx.gradeRevision.update({
    where: { id },
    data: {
      state: "RETURNED",
      returnedAt: now,
      changeReason: input.changeReason ?? null,
      graderId: actor.id,
      version: { increment: 1 },
    },
  });
  const payload = {
    assignmentId: target.assignmentId,
    classId: target.assignment.classId,
    targetId: target.id,
    attemptId: grade.attemptId,
    gradeRevisionId: id,
  };
  await recordM05(tx, {
    workspaceId,
    actorId: actor.id,
    requestId: actor.requestId,
    event:
      grade.number > 1 ? M05_EVENTS.gradeCorrected : M05_EVENTS.gradeReturned,
    targetType: "GradeRevision",
    targetId: id,
    ...(previous && {
      before: {
        gradeRevisionId: previous.id,
        mode: previous.mode,
        score: previous.score?.toString() ?? null,
        maxScore: previous.maxScore?.toString() ?? null,
        passed: previous.passed,
      },
    }),
    after: {
      mode: grade.mode,
      score: grade.score?.toString() ?? null,
      maxScore: grade.maxScore?.toString() ?? null,
      passed: grade.passed,
    },
    outbox: { dedupeKey: id, payload },
  });
  await signalAssignment(tx, target.assignmentId, "grading_changed");
  return { id, attemptId: grade.attemptId, returnedAt: now.toISOString() };
}
export function returnGrade(
  actor: M01Actor,
  id: string,
  raw: unknown,
  key?: string,
) {
  const input = gradeReturn.parse(raw);
  return withIdempotency(
    {
      actorId: actor.id,
      operation: M05_EVENTS.gradeReturned + "." + id,
      key,
      payload: input,
    },
    (guard) =>
      withM05Errors(() =>
        teacherTransaction(actor, { write: true }, (scope) =>
          guard(scope.tx, () => publishGrade(scope, actor, id, input)),
        ),
      ),
  );
}
export async function returnGrades(
  actor: M01Actor,
  raw: unknown,
  key?: string,
) {
  const { items } = bulkReturn.parse(raw);
  const results = [];
  for (const item of items) {
    try {
      await returnGrade(actor, item.gradeId, item, key);
      results.push({ id: item.gradeId, ok: true, reason: null });
    } catch (e) {
      if (!(e instanceof DomainError)) throw e;
      results.push({ id: item.gradeId, ok: false, reason: e.code });
    }
  }
  return results;
}
export function resolveReview(
  actor: M01Actor,
  id: string,
  raw: unknown,
  correct: boolean,
) {
  const { response } = reviewResponse.parse(raw);
  return withM05Errors(() =>
    teacherTransaction(actor, { write: true }, async (scope) => {
      const { tx, workspaceId } = scope;
      const dispute = await tx.gradeDispute.findFirst({
        where: { id, workspaceId },
      });
      if (!dispute) throw m05Error("DISPUTE_NOT_FOUND");
      const { grade, target } = await lockedGrade(
        scope,
        dispute.gradeRevisionId,
      );
      let resultingRevisionId: string | null = null;
      if (correct) {
        const draftId = m05IdSchema.parse(
          (raw as Record<string, unknown>).gradeId,
        );
        const draft = await tx.gradeRevision.findFirst({
          where: {
            workspaceId,
            id: draftId,
            attemptId: grade.attemptId,
            state: "DRAFT",
            number: { gt: grade.number },
          },
        });
        if (!draft) stale();
        await publishGrade(scope, actor, draft.id, raw);
        resultingRevisionId = draft.id;
      }
      const updated = await tx.gradeDispute.updateMany({
        where: { workspaceId, id, status: "PENDING" },
        data: {
          status: correct ? "CORRECTED" : "KEPT",
          response,
          resolvedById: actor.id,
          resolvedAt: await dbNow(tx),
          resultingRevisionId,
          version: { increment: 1 },
        },
      });
      if (!updated.count) throw m05Error("DISPUTE_NOT_FOUND", undefined, 409);
      await recordM05(tx, {
        workspaceId,
        actorId: actor.id,
        requestId: actor.requestId,
        event: M05_EVENTS.disputeResolved,
        targetType: "GradeDispute",
        targetId: id,
        outbox: {
          dedupeKey: id,
          payload: {
            assignmentId: target.assignmentId,
            classId: target.assignment.classId,
            targetId: target.id,
            gradeRevisionId: grade.id,
            disputeId: id,
          },
        },
      });
      await signalAssignment(tx, target.assignmentId, "grading_changed");
      return { id };
    }),
  );
}

export function detachGradeFile(
  actor: M01Actor,
  id: string,
  assetId: string,
  raw: unknown,
) {
  const { expectedVersion } = gradeReturn.parse(raw);
  return withM05Errors(() =>
    teacherTransaction(actor, { write: true }, async (scope) => {
      const { tx, workspaceId } = scope;
      const { grade, target } = await lockedGrade(scope, id);
      if (grade.state !== "DRAFT" || grade.version !== expectedVersion) stale();
      const removed = await tx.gradeAttachment.deleteMany({
        where: { workspaceId, gradeRevisionId: id, assetId },
      });
      if (!removed.count)
        throw new DomainError("FILE_NOT_FOUND", undefined, 404);
      const draft = await tx.gradeRevision.update({
        where: { id },
        data: { version: { increment: 1 } },
        select: { version: true },
      });
      await signalAssignment(tx, target.assignmentId, "grading_changed", {
        teacherOnly: true,
      });
      return draft;
    }),
  );
}
