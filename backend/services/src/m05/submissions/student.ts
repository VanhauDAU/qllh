import {
  compatibleQuizAnswers,
  quizPublic,
  quizUnanswered,
  slotQuestion,
} from "@qllh/domain";
import {
  assertQuizAnswers,
  assertQuizRevision,
  quizScoringInput,
  memberQuizAnswers,
  readQuizRun,
  writeQuizAttempt,
} from "./quiz";
import { dbNow, memberTransaction } from "../shared/context";
import type { Prisma } from "@qllh/database";
import {
  M05_EVENTS,
  quizRunDecision,
  effectiveMaxBytes,
  m05IdSchema,
  type M05Link,
  type SubmissionForm,
  type SubmitDecision,
} from "@qllh/domain";
import {
  draftCommand,
  submitCommand,
} from "../../../../domain/src/m05-submissions";
import {
  withIdempotency,
  type IdempotencyOptions,
} from "../../m01/idempotency";
import type { M01Actor } from "../../m01/shared";
import { m04Error } from "../../m04/shared";
import {
  detachMemberFile,
  lockMemberAssignment,
  memberSubmission,
  m05Error,
  openMemberDraft,
  readM05Settings,
  recordM05,
  saveMemberDraft,
  signalAssignment,
  submitMemberDraft,
  withM05Errors,
  type MemberSubmissionFile,
} from "../shared";
import { submissionLimitKeys } from "./read";

function assertAllowed(
  decision: SubmitDecision,
): asserts decision is Extract<SubmitDecision, { allowed: true }> {
  if (decision.allowed) return;
  if (decision.reason === "MEMBER_NOT_ACTIVE")
    throw m05Error("MEMBER_NOT_ACTIVE");
  throw m05Error("SUBMISSION_CLOSED", { reason: decision.reason });
}

function validateContent(
  allowed: readonly SubmissionForm[],
  content: { text: string; links: readonly M05Link[] },
  limits: Record<"submission.max_text_chars" | "submission.max_links", number>,
) {
  if (content.text && !allowed.includes("TEXT"))
    throw m05Error("SUBMISSION_FORM_NOT_ALLOWED", { form: "TEXT" });
  if (content.links.length && !allowed.includes("LINK"))
    throw m05Error("SUBMISSION_FORM_NOT_ALLOWED", { form: "LINK" });
  if (content.text.length > limits["submission.max_text_chars"])
    throw m05Error("SUBMISSION_LIMIT", {
      kind: "TEXT",
      limit: limits["submission.max_text_chars"],
    });
  if (content.links.length > limits["submission.max_links"])
    throw m05Error("SUBMISSION_LIMIT", {
      kind: "LINKS",
      limit: limits["submission.max_links"],
    });
}

function validateFiles(
  allowed: readonly SubmissionForm[],
  files: MemberSubmissionFile[],
  limits: Record<
    | "submission.max_files"
    | "submission.max_file_bytes"
    | "submission.max_total_bytes",
    number
  >,
) {
  if (!files.length) return;
  if (!allowed.includes("FILE"))
    throw m05Error("SUBMISSION_FORM_NOT_ALLOWED", { form: "FILE" });
  if (
    files.some(
      (file) =>
        file.status !== "READY" || file.bytes === null || !file.formatGroup,
    )
  )
    throw m04Error("OBJECT_NOT_READY");
  if (files.length > limits["submission.max_files"])
    throw m05Error("SUBMISSION_LIMIT", {
      kind: "FILES",
      limit: limits["submission.max_files"],
    });
  for (const file of files) {
    const max = effectiveMaxBytes(
      file.formatGroup!,
      "SUBMISSION_FILE",
      limits["submission.max_file_bytes"],
    );
    if (file.bytes! > max)
      throw m04Error("FILE_TOO_LARGE", {
        maxBytes: max,
        group: file.formatGroup,
      });
  }
  if (
    files.reduce((total, file) => total + file.bytes!, 0) >
    limits["submission.max_total_bytes"]
  )
    throw m05Error("SUBMISSION_LIMIT", {
      kind: "TOTAL_BYTES",
      limit: limits["submission.max_total_bytes"],
    });
}

export async function writeStudentDraft(
  actor: M01Actor,
  id: string,
  raw: unknown,
) {
  m05IdSchema.parse(id);
  const input = draftCommand.parse(raw);
  return withM05Errors(() =>
    memberTransaction(actor, input.membershipId, async ({ tx }) => {
      const { row, state, now } = await lockMemberAssignment(tx, id);
      const run = await readQuizRun(tx, row.membershipId, id);
      assertAllowed(quizRunDecision(state, now, run));
      const counted = run?.settings.attempts != null;
      if (input.action === "open") {
        const { attemptId, created } = await openMemberDraft(tx, row, {
          copyCurrent: !counted,
        });
        if (
          created &&
          !counted &&
          row.currentAttemptId &&
          !row.resubmitRequestId
        ) {
          const quiz = await quizScoringInput(tx, attemptId);
          if (quiz) {
            const prior =
              (await memberQuizAnswers(tx, row.membershipId, id)).find(
                ({ attemptId }) => attemptId === row.currentAttemptId,
              )?.answers ?? {};
            await writeQuizAttempt(
              tx,
              attemptId,
              quiz,
              compatibleQuizAnswers(quizPublic(quiz.quiz), prior),
              false,
            );
          }
        }
        const attempts = await memberSubmission(tx, row.membershipId, id);
        return {
          draft: attempts.find((attempt) => attempt.attemptId === attemptId)!,
        };
      }
      if (row.draftAttemptId !== input.attemptId)
        throw m05Error("SUBMISSION_DRAFT_STALE");
      if (input.action === "tabHidden") {
        if (run?.settings.trackTabSwitches)
          await tx.$executeRaw`SELECT m05_member_quiz_tab_hidden(${input.attemptId})`;
        return {};
      }
      if (input.action === "detach") {
        await detachMemberFile(tx, input);
        return {};
      }
      const limits = await readM05Settings(tx, [
        "submission.max_text_chars",
        "submission.max_links",
      ]);
      validateContent(row.allowedForms, input, limits);
      const quiz = await quizScoringInput(tx, input.attemptId);
      if (quiz) {
        assertQuizRevision(quiz, input.revisionId);
        assertQuizAnswers(
          quiz.quiz,
          input.quizAnswers ?? {},
          limits["submission.max_text_chars"] - input.text.length,
        );
      }
      const version = await saveMemberDraft(tx, input);
      if (quiz)
        await writeQuizAttempt(
          tx,
          input.attemptId,
          quiz,
          input.quizAnswers ?? {},
          false,
        );
      return { version, savedAt: now.toISOString() };
    }),
  );
}

class CrossedSubmissionDeadline extends Error {}

async function submitLocked(
  tx: Prisma.TransactionClient,
  actor: M01Actor,
  id: string,
  input: ReturnType<typeof submitCommand.parse>,
) {
  const { row, state, now } = await lockMemberAssignment(tx, id);
  const run = await readQuizRun(tx, row.membershipId, id);
  assertAllowed(quizRunDecision(state, now, run, true));
  if (
    row.draftAttemptId !== input.attemptId ||
    row.draftVersion !== input.expectedVersion
  )
    throw m05Error("SUBMISSION_DRAFT_STALE");
  const draft = (await memberSubmission(tx, row.membershipId, id)).find(
    (attempt) => attempt.attemptId === input.attemptId,
  );
  if (!draft) throw m05Error("SUBMISSION_NOT_FOUND");
  const limits = await readM05Settings(tx, submissionLimitKeys);
  validateContent(row.allowedForms, draft, limits);
  validateFiles(row.allowedForms, draft.files, limits);
  const expired =
    run?.expiresAt && now.getTime() >= new Date(run.expiresAt).getTime();
  const quiz = await quizScoringInput(tx, input.attemptId);
  if (quiz) {
    assertQuizRevision(quiz, input.revisionId);
    if (quiz.draftRevisionId !== quiz.revisionId)
      throw m05Error("SUBMISSION_DRAFT_STALE");
    assertQuizAnswers(
      quiz.quiz,
      quiz.answers,
      limits["submission.max_text_chars"] - draft.text.length,
    );
    await writeQuizAttempt(tx, input.attemptId, quiz, quiz.answers, true);
  }
  // Nháp mở sẵn mọi câu với giá trị rỗng: đếm câu thật sự có trả lời.
  const answered =
    quiz?.quiz.questions.some(
      (q) =>
        quizUnanswered(
          q,
          Object.hasOwn(quiz.answers, q.id) ? quiz.answers[q.id] : undefined,
        ).length < (slotQuestion(q.kind) ? q.slots.length : 1),
    ) ?? false;
  if (
    !expired &&
    !answered &&
    !draft.text.trim() &&
    !draft.links.length &&
    !draft.files.length
  )
    throw m05Error("SUBMISSION_EMPTY");

  // Kiểm lại sau khi xác nhận nội dung và đối chiếu giờ mà hàm nền đóng dấu.
  const decision = quizRunDecision(state, await dbNow(tx), run, true);
  assertAllowed(decision);
  const result = await submitMemberDraft(tx, { ...input, late: decision.late });
  const atSubmission = quizRunDecision(state, result.submittedAt, run, true);
  assertAllowed(atSubmission);
  // Nếu vừa qua hạn và được nộp muộn, rollback rồi nộp lại với đúng cờ late.
  if (atSubmission.late !== decision.late)
    throw new CrossedSubmissionDeadline();

  await recordM05(tx, {
    event: M05_EVENTS.submissionSubmitted,
    actorId: actor.id,
    workspaceId: row.workspaceId,
    requestId: actor.requestId,
    targetType: "SubmissionAttempt",
    targetId: input.attemptId,
    after: {
      replacedAttemptId: result.replacedAttemptId,
      resubmitRequestId: result.resubmitRequestId,
      late: decision.late,
    },
    outbox: {
      dedupeKey: input.attemptId,
      payload: {
        classId: row.classId,
        assignmentId: id,
        targetId: row.targetId,
        attemptId: input.attemptId,
      },
    },
  });
  await signalAssignment(tx, id, "assignments_changed");
  await signalAssignment(tx, id, "grading_changed", { teacherOnly: true });
  return {
    attemptId: input.attemptId,
    submittedAt: result.submittedAt.toISOString(),
    late: decision.late,
    replacedAttemptId: result.replacedAttemptId,
    resubmitRequestId: result.resubmitRequestId,
  };
}

export async function submitStudentAssignment(
  actor: M01Actor,
  id: string,
  raw: unknown,
  options?: IdempotencyOptions,
) {
  m05IdSchema.parse(id);
  const input = submitCommand.parse(raw);
  const run = () =>
    withIdempotency(
      {
        actorId: actor.id,
        operation: M05_EVENTS.submissionSubmitted,
        key: options?.idempotencyKey,
        payload: { assignmentId: id, ...input },
      },
      (guard) =>
        withM05Errors(() =>
          memberTransaction(actor, input.membershipId, ({ tx }) =>
            guard(tx, () => submitLocked(tx, actor, id, input)),
          ),
        ),
    );
  try {
    return await run();
  } catch (error) {
    if (!(error instanceof CrossedSubmissionDeadline)) throw error;
    return run();
  }
}
