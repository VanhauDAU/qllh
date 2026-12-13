import { isDeepStrictEqual } from "node:util";
import type { Prisma } from "@qllh/database";
import {
  compatibleQuizAnswers,
  DomainError,
  quizAnswerLength,
  quizAnswersSchema,
  quizPublic,
  scoreQuiz,
  quizAssessmentSchema,
  type QuizRun,
  type PublicQuiz,
  type Quiz,
  type QuizAnswers,
  type QuizMarks,
  type QuizQuestion,
} from "@qllh/domain";
import { readQuiz } from "../assignments/common";
import { m05Error } from "../shared/errors";

type Tx = Prisma.TransactionClient;
type QuizReview = {
  keys: Record<string, QuizQuestion["key"]>;
  explanations: Record<string, NonNullable<QuizQuestion["explanation"]>>;
  marks: Record<string, Omit<QuizMarks[string], "reason">>;
};

export async function memberQuizViews(
  tx: Tx,
  membershipId: string,
  assignmentId: string,
) {
  const views = await tx.$queryRaw<
    Array<{ revisionId: string; quiz: PublicQuiz }>
  >`
    SELECT * FROM m05_quiz_member_view(${membershipId}, ${assignmentId})`;
  const answers = await memberQuizAnswers(tx, membershipId, assignmentId);
  const reviews = await tx.$queryRaw<Array<{ attemptId: string } & QuizReview>>`
    SELECT * FROM m05_quiz_member_review_details(${membershipId}, ${assignmentId})`;
  return {
    quizzes: Object.fromEntries(
      views.map(({ revisionId, quiz }) => [revisionId, quiz]),
    ),
    quizAnswers: Object.fromEntries(
      answers.map(({ attemptId, answers }) => [attemptId, answers]),
    ),
    quizReviews: Object.fromEntries(
      reviews.map(({ attemptId, keys, marks, explanations }) => [
        attemptId,
        { keys, marks, explanations } satisfies QuizReview,
      ]),
    ),
  } as Partial<{
    quizzes: Record<string, PublicQuiz>;
    quizAnswers: Record<string, QuizAnswers>;
    quizReviews: Record<string, QuizReview>;
  }>;
}

export function memberQuizAnswers(
  tx: Tx,
  membershipId: string,
  assignmentId: string,
) {
  return tx.$queryRaw<Array<{ attemptId: string; answers: QuizAnswers }>>`
    SELECT * FROM m05_quiz_member_answers(${membershipId}, ${assignmentId})`;
}

export async function quizScoringInput(tx: Tx, attemptId: string) {
  const [row] = await tx.$queryRaw<
    Array<{
      revisionId: string;
      draftRevisionId: string;
      quiz: Prisma.JsonValue;
      answers: Prisma.JsonValue;
    }>
  >`SELECT * FROM m05_quiz_scoring_input(${attemptId})`;
  const quiz = readQuiz(row?.quiz);
  return quiz && row
    ? { ...row, quiz, answers: quizAnswersSchema.parse(row.answers) }
    : null;
}

export function assertQuizRevision(
  current: { revisionId: string },
  revisionId: string | undefined,
) {
  if (revisionId !== current.revisionId)
    throw m05Error("SUBMISSION_DRAFT_STALE");
}

export function assertQuizAnswers(
  quiz: Quiz,
  answers: QuizAnswers,
  maxChars: number,
) {
  if (quizAnswerLength(answers) > maxChars)
    throw m05Error("SUBMISSION_LIMIT", { kind: "TEXT", limit: maxChars });
  if (
    !isDeepStrictEqual(
      answers,
      compatibleQuizAnswers(quizPublic(quiz), answers),
    )
  )
    throw new DomainError("VALIDATION_ERROR", undefined, 400, {
      field: "quizAnswers",
    });
}

export async function writeQuizAttempt(
  tx: Tx,
  attemptId: string,
  current: { revisionId: string; quiz: Quiz },
  answers: QuizAnswers,
  submit: boolean,
) {
  const scores = submit ? scoreQuiz(current.quiz, answers) : {};
  const [row] = await tx.$queryRaw<
    Array<{ saved: boolean }>
  >`SELECT m05_quiz_write_attempt(
    ${attemptId}, ${current.revisionId}, ${JSON.stringify(answers)}::jsonb, ${JSON.stringify(scores)}::jsonb
  ) AS saved`;
  if (!row?.saved) throw m05Error("SUBMISSION_DRAFT_STALE");
}

export async function readQuizRun(
  tx: Tx,
  membershipId: string,
  assignmentId: string,
): Promise<QuizRun | null> {
  const [row] = await tx.$queryRaw<
    Array<{ settings: unknown; submitted: number; expiresAt: Date | null }>
  >`
    SELECT * FROM m05_member_quiz_run(${membershipId}, ${assignmentId})`;
  return row
    ? {
        settings: quizAssessmentSchema.parse(row.settings),
        submitted: row.submitted,
        expiresAt: row.expiresAt?.toISOString() ?? null,
      }
    : null;
}

export function readQuizRetries(tx: Tx, membershipId: string | null) {
  return tx.$queryRaw<
    Array<{
      targetId: string;
      maxAttempts: number;
      submitted: number;
      expiresAt: Date | null;
    }>
  >`
    SELECT * FROM m05_member_quiz_retries(${membershipId}::text)`;
}
