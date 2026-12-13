import { readQuiz } from "../assignments/common";
import type { z } from "zod";
import { withIdempotency } from "../../m01/idempotency";
import {
  teacherTransaction,
  dbNow,
  type TeacherScope,
} from "../shared/context";
import {
  DomainError,
  M05_EVENTS,
  RETURN_UNCONFIRMED,
  type BulkReturnResult,
  classAllows,
  validateGrade,
  quizMarksSchema,
  type QuizMarks,
} from "@qllh/domain";
import type { M01Actor } from "../../m01/shared";
import { m04Error } from "../../m04/shared";
import {
  gradeDraft,
  privateNote,
  gradeReturn,
  bulkReturn,
  reviewCorrect,
  reviewKeep,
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
    include: {
      revision: { select: { gradeMode: true, maxScore: true, quiz: true } },
    },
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
      const quiz = readQuiz(attempt.revision.quiz);
      const auto = attempt.quizAutoScores as Record<string, number | null>;
      const quizMarks: QuizMarks = {};
      if (quiz) {
        const provided =
          input.quizMarks ?? quizMarksSchema.parse(last?.quizMarks ?? {});
        for (const q of quiz.questions) {
          const mark = Object.hasOwn(provided, q.id)
            ? provided[q.id]
            : undefined;
          const calculated = auto[q.id];
          if (mark) {
            if (mark.points > q.points)
              throw m05Error("SCORE_OUT_OF_RANGE", {
                maxScore: q.points / 100,
              });
            quizMarks[q.id] = mark;
          } else if (calculated != null) {
            quizMarks[q.id] = { points: calculated, feedback: "", reason: "" };
          }
        }
      }
      const fields = {
        score: quiz
          ? quiz.questions.every((q) => Object.hasOwn(quizMarks, q.id))
            ? Object.values(quizMarks).reduce(
                (total, mark) => total + mark.points,
                0,
              ) / 100
            : null
          : input.score,
        ...(quiz ? { quizMarks } : {}),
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
      // Lần nộp đã bị thay thì không mở bản chấm đầu tiên: bản đó không bao giờ
      // trả được và tệp của lần nộp có thể đang được dọn.
      if (!last && target.submission?.currentAttemptId !== id) stale();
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
  const { target, attempt } = await lockAttempt(scope, found.attemptId);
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
  return { grade, target, attempt };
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
          quizMarks: Object.fromEntries(
            Object.entries(quizMarksSchema.parse(grade.quizMarks)).map(
              ([id, mark]) => [id, { ...mark, reason: "" }],
            ),
          ),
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
  const { grade, target, attempt } = await lockedGrade(scope, id);
  if (grade.state !== "DRAFT") throw m05Error("GRADE_ALREADY_RETURNED");
  if (grade.version !== input.expectedVersion) stale();
  if (
    target.submission?.currentAttemptId !== grade.attemptId &&
    grade.number === 1 &&
    !(
      attempt.state === "RETAINED" &&
      readQuiz(attempt.revision.quiz)?.assessment
    )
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
    select: {
      id: true,
      mode: true,
      score: true,
      maxScore: true,
      passed: true,
    },
  });
  const quiz = readQuiz(attempt.revision.quiz);
  if (quiz && grade.number === 1) {
    const automatic = attempt.quizAutoScores as Record<string, number | null>;
    const marks = quizMarksSchema.parse(grade.quizMarks);
    if (
      quiz.questions.some(({ id }) => {
        const mark = marks[id];
        return (
          mark &&
          automatic[id] != null &&
          automatic[id] !== mark.points &&
          !mark.reason.trim()
        );
      })
    )
      throw m05Error("CHANGE_REASON_REQUIRED");
  }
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
/** Lỗi lạ liên tiếp chừng này lần thì coi là lỗi toàn hệ thống, thôi thử tiếp. */
const BULK_FAILURE_LIMIT = 3;
/**
 * Trả hàng loạt: mỗi mục một transaction và một kết quả riêng. Lỗi hạ tầng ở
 * một mục không làm mất biên nhận của các mục đã trả; mục đó mang
 * `RETURN_UNCONFIRMED` vì có thể đã ghi xong trước khi mất phản hồi.
 */
export async function returnGrades(
  actor: M01Actor,
  raw: unknown,
  key?: string,
): Promise<BulkReturnResult[]> {
  const { items } = bulkReturn.parse(raw);
  const results: BulkReturnResult[] = [];
  let failures = 0;
  for (const item of items) {
    const id = item.gradeId;
    if (failures >= BULK_FAILURE_LIMIT) {
      results.push({ id, ok: false, reason: RETURN_UNCONFIRMED });
      continue;
    }
    try {
      await returnGrade(actor, id, item, key);
      results.push({ id, ok: true, reason: null });
      failures = 0;
    } catch (e) {
      const known = e instanceof DomainError;
      failures = known ? 0 : failures + 1;
      if (!known)
        console.error("m05.grades.return-bulk", {
          requestId: actor.requestId,
          gradeRevisionId: id,
          error: e instanceof Error ? e.name : "UNKNOWN",
        });
      results.push({
        id,
        ok: false,
        reason: known ? e.code : RETURN_UNCONFIRMED,
      });
    }
  }
  return results;
}
/**
 * Trả lời một đề nghị xem lại. Chỉ chạy khi đề nghị còn chờ: đã rút hoặc đã có
 * trả lời thì không công bố điểm mới và không ghi gì.
 */
export function resolveReview(
  actor: M01Actor,
  id: string,
  raw: unknown,
  correct: boolean,
  key?: string,
) {
  const answer = correct
    ? { correct: true as const, ...reviewCorrect.parse(raw) }
    : { correct: false as const, ...reviewKeep.parse(raw) };
  return withIdempotency(
    {
      actorId: actor.id,
      operation: M05_EVENTS.disputeResolved + "." + id,
      key,
      payload: answer,
    },
    (guard) =>
      withM05Errors(() =>
        teacherTransaction(actor, { write: true }, (scope) =>
          guard(scope.tx, () => answerReview(scope, actor, id, answer)),
        ),
      ),
  );
}
async function answerReview(
  scope: TeacherScope,
  actor: M01Actor,
  id: string,
  answer:
    | ({ correct: true } & z.infer<typeof reviewCorrect>)
    | ({ correct: false } & z.infer<typeof reviewKeep>),
) {
  const { tx, workspaceId } = scope;
  const found = await tx.gradeDispute.findFirst({
    where: { id, workspaceId },
    select: { gradeRevisionId: true },
  });
  if (!found) throw m05Error("DISPUTE_NOT_FOUND");
  const { grade, target } = await lockedGrade(scope, found.gradeRevisionId);
  // Học viên rút đề nghị không khóa bài, nên khóa chính dòng này rồi mới kiểm.
  const [dispute] = await tx.$queryRaw<{ status: string }[]>`
    SELECT status::text AS status FROM "GradeDispute"
    WHERE id = ${id} AND "workspaceId" = ${workspaceId} FOR UPDATE`;
  if (dispute?.status !== "PENDING") throw m05Error("DISPUTE_NOT_PENDING");
  let resultingRevisionId: string | null = null;
  if (answer.correct) {
    const draft = await tx.gradeRevision.findFirst({
      where: {
        workspaceId,
        id: answer.gradeId,
        attemptId: grade.attemptId,
        state: "DRAFT",
        number: { gt: grade.number },
      },
      select: { id: true },
    });
    if (!draft) stale();
    await publishGrade(scope, actor, draft.id, answer);
    resultingRevisionId = draft.id;
  } else {
    // Máy khác vừa trả điểm mới thì câu "giữ điểm" không còn nói về điểm đó.
    const current = await tx.gradeRevision.findFirst({
      where: { workspaceId, attemptId: grade.attemptId, state: "RETURNED" },
      orderBy: { number: "desc" },
      select: { id: true },
    });
    if (current?.id !== answer.currentGradeId) stale();
  }
  await tx.gradeDispute.update({
    where: { workspaceId_id: { workspaceId, id } },
    data: {
      status: answer.correct ? "CORRECTED" : "KEPT",
      response: answer.response,
      resolvedById: actor.id,
      resolvedAt: await dbNow(tx),
      resultingRevisionId,
      version: { increment: 1 },
    },
  });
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
