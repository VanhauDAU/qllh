import { memberQuizViews, readQuizRetries, readQuizRun } from "./quiz";
import { dbNow, studentReadTransaction } from "../shared/context";
import {
  M05_LIMITS,
  quizRunDecision,
  effectiveDue,
  m05IdSchema,
  submissionLabel,
} from "@qllh/domain";
import {
  assignmentGroup,
  memberAssignmentQuery,
} from "../../../../domain/src/m05-submissions";
import type { M01Actor } from "../../m01/shared";
import {
  memberAssignment,
  memberAssignmentDetail,
  memberAssignments,
  memberDeadlineState,
  memberSubmission,
  m05Error,
  readM05Settings,
  type MemberAssignmentRow,
} from "../shared";

export const submissionLimitKeys = [
  "submission.max_files",
  "submission.max_file_bytes",
  "submission.max_total_bytes",
  "submission.max_links",
  "submission.max_text_chars",
] as const;

function summary(row: MemberAssignmentRow, now: Date, maxReplacements: number) {
  const state = memberDeadlineState(row, maxReplacements);
  return {
    assignmentId: row.assignmentId,
    membershipId: row.membershipId,
    classId: row.classId,
    className: row.className,
    timezone: row.timezone,
    title: row.title,
    dueAt:
      effectiveDue(
        state.target,
        state.assignment,
        state.openResubmit,
      )?.toISOString() ?? null,
    label: submissionLabel(
      { ...state, late: row.late, returned: row.gradeId !== null },
      now,
    ),
    submittedAt: row.submittedAt?.toISOString() ?? null,
  };
}

export async function listStudentAssignments(actor: M01Actor, raw: unknown) {
  const query = memberAssignmentQuery.parse(raw);
  return studentReadTransaction(actor, async (tx) => {
    const now = await dbNow(tx);
    const membershipId = query.membershipId ?? null;
    const rows = await memberAssignments(tx, membershipId);
    const retries = new Map(
      (await readQuizRetries(tx, membershipId)).map((retry) => [
        retry.targetId,
        retry,
      ]),
    );
    const items = rows
      .map((row) => {
        const item = summary(row, now, 0);
        const retry = retries.get(row.targetId);
        if (!retry) return { ...item, quizRetry: null };
        const state = memberDeadlineState(row, 0);
        const decision = quizRunDecision(
          state,
          now,
          {
            settings: { attempts: retry.maxAttempts },
            submitted: retry.submitted,
            expiresAt: retry.expiresAt?.toISOString() ?? null,
          },
          row.hasDraft,
        );
        const remaining = retry.maxAttempts - retry.submitted;
        return {
          ...item,
          quizRetry:
            !state.openResubmit && decision.allowed && remaining > 0
              ? {
                  remaining,
                  until: row.hasDraft || row.allowLate ? null : item.dueAt,
                }
              : null,
        };
      })
      .filter(
        (row) =>
          !query.state ||
          assignmentGroup(row.label) === query.state ||
          (query.state === "todo" && row.quizRetry !== null),
      )
      .sort(
        (a, b) =>
          Number(b.label === "RESUBMIT") - Number(a.label === "RESUBMIT") ||
          (a.dueAt === b.dueAt
            ? 0
            : (a.dueAt ?? "~").localeCompare(b.dueAt ?? "~")),
      );
    const index = query.cursor
      ? items.findIndex((row) => row.assignmentId === query.cursor) + 1
      : 0;
    const page = items.slice(index, index + M05_LIMITS.pageSizeDefault);
    return {
      now: now.toISOString(),
      items: page,
      nextCursor:
        index + page.length < items.length ? page.at(-1)!.assignmentId : null,
    };
  });
}

export async function readStudentAssignment(actor: M01Actor, id: string) {
  m05IdSchema.parse(id);
  return studentReadTransaction(actor, async (tx) => {
    const row = await memberAssignment(tx, id);
    if (!row) throw m05Error("ASSIGNMENT_NOT_FOUND");
    const now = await dbNow(tx);
    const settings = await readM05Settings(tx, [
      ...submissionLimitKeys,
      "submission.max_replacements",
    ]);
    const max = settings["submission.max_replacements"];
    const state = memberDeadlineState(row, max);
    const revisions = await memberAssignmentDetail(tx, row.membershipId, id);
    const attempts = await memberSubmission(tx, row.membershipId, id);
    const quizRun = await readQuizRun(tx, row.membershipId, id);
    const quizViews = await memberQuizViews(tx, row.membershipId, id);
    const current = revisions.find((revision) => revision.isCurrent);
    const currentQuiz = current && quizViews.quizzes?.[current.revisionId];
    const quizScoring =
      currentQuiz && current
        ? ({
            maxScore: current.maxScore?.toString() ?? null,
            result: quizRun?.settings.result ?? "LAST",
            returnMode: currentQuiz.returnMode,
          } as const)
        : undefined;
    if (
      quizRun?.settings.minutes &&
      current &&
      !attempts.some(
        (attempt) =>
          attempt.state === "DRAFT" ||
          attempt.revisionId === current.revisionId,
      )
    ) {
      delete quizViews.quizzes?.[current.revisionId];
    }
    return {
      ...summary(row, now, max),
      ...quizViews,
      ...(quizScoring ? { quizScoring } : ({} as { quizScoring?: never })),
      ...(quizRun ? { quizRun } : ({} as { quizRun?: never })),
      now: now.toISOString(),
      decision: quizRunDecision(state, now, quizRun),
      deadlineState: state,
      allowedForms: row.allowedForms,
      allowLate: row.allowLate,
      contentReadable: row.contentReadable,
      changedAfterSubmit: row.changedAfterSubmit,
      resubmitReason: row.resubmitReason,
      currentAttemptId: row.currentAttemptId,
      revisions: revisions.map(({ maxScore, publishedAt, ...revision }) => ({
        ...revision,
        maxScore: maxScore?.toString() ?? null,
        publishedAt: publishedAt.toISOString(),
      })),
      attempts: attempts.map(({ updatedAt, submittedAt, ...attempt }) => ({
        ...attempt,
        updatedAt: updatedAt.toISOString(),
        submittedAt: submittedAt?.toISOString() ?? null,
      })),
      limits: {
        files: settings["submission.max_files"],
        fileBytes: settings["submission.max_file_bytes"],
        totalBytes: settings["submission.max_total_bytes"],
        links: settings["submission.max_links"],
        chars: settings["submission.max_text_chars"],
      },
    };
  });
}

export type StudentAssignment = Awaited<
  ReturnType<typeof readStudentAssignment>
>;
export type StudentAssignmentCard = Awaited<
  ReturnType<typeof listStudentAssignments>
>["items"][number];
export type StudentAssignmentPage = Awaited<
  ReturnType<typeof listStudentAssignments>
>;
