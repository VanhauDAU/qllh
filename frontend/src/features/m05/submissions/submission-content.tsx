"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ExternalLink, EyeOff } from "lucide-react";
import { legacyQuizReveal, quizUnanswered, type M05Link } from "@qllh/domain";
import { Button } from "@qllh/ui/components/button";
import { DataPanel } from "@/features/portals/shared/data-panel";
import { formatDateTime } from "@/lib/format";
import { formatQuizKey, QuizPlayer } from "../quiz/quiz-player";
import { QuestionExplanation } from "../quiz/question-explanation";
import { ReviewBadge, ReviewNote } from "../quiz/quiz-review";
import { useQuizLabels } from "../quiz/labels";
import { memberFileHref } from "../shared/links";
import { AssignmentStatus } from "./assignment-labels";
import { SubmissionFileLink, SubmissionFiles } from "./submission-files";
import type { StudentAssignment, StudentAttempt } from "./submissions-api";

export function SubmissionLink({ link }: { link: M05Link }) {
  let href: string;
  try {
    const url = new URL(link.url);
    if (url.protocol !== "https:") return null;
    href = url.href;
  } catch {
    return null;
  }
  return (
    <a
      className="inline-flex min-h-11 max-w-full items-center gap-2 text-sm font-medium text-primary underline decoration-primary/35 underline-offset-4"
      href={href}
      target="_blank"
      rel="noopener noreferrer"
    >
      <ExternalLink aria-hidden className="size-4 shrink-0" />
      <span className="wrap-anywhere">{link.label || link.url}</span>
    </a>
  );
}

function PromptBody({
  revision,
  membershipId,
}: {
  revision: StudentAssignment["revisions"][number];
  membershipId: string;
}) {
  const t = useTranslations();
  const [expanded, setExpanded] = useState(false);
  const long =
    revision.body.length > 320 || revision.body.split("\n").length > 5;
  const preview = revision.body.split("\n", 5).join("\n").slice(0, 320);
  return (
    <div className="grid gap-3">
      {revision.body ? (
        <div>
          <p className="text-sm leading-relaxed wrap-anywhere whitespace-pre-wrap">
            {long && !expanded ? `${preview.trimEnd()}…` : revision.body}
          </p>
          {long ? (
            <Button
              className="mt-1 min-h-11"
              type="button"
              variant="ghost"
              aria-expanded={expanded}
              onClick={() => setExpanded(!expanded)}
            >
              {t(
                expanded ? "m05SubmissionsShowLess" : "m05SubmissionsShowMore",
              )}
            </Button>
          ) : null}
        </div>
      ) : null}
      {revision.links.length || revision.attachments.length ? (
        <ul className="grid gap-1">
          {revision.links.map((link, i) => (
            <li key={i}>
              <SubmissionLink link={link} />
            </li>
          ))}
          {revision.attachments.map((file) => (
            <li key={file.versionId}>
              {file.assetId && file.ready ? (
                <SubmissionFileLink
                  membershipId={membershipId}
                  assetId={file.assetId}
                  name={file.name}
                  group={file.formatGroup}
                  bytes={file.bytes}
                />
              ) : file.externalUrl ? (
                <SubmissionLink
                  link={{ url: file.externalUrl, label: file.name }}
                />
              ) : (
                <p className="text-sm text-muted-foreground wrap-anywhere">
                  {file.name} · {t("m05SubmissionsFileMissing")}
                </p>
              )}
              {file.caption ? (
                <p className="pl-2 text-xs text-muted-foreground wrap-anywhere">
                  {file.caption}
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export function AssignmentPrompt({
  assignment,
  hideTitle = false,
}: {
  assignment: StudentAssignment;
  hideTitle?: boolean;
}) {
  const t = useTranslations();
  const current = assignment.revisions.find((revision) => revision.isCurrent);
  const previousId = assignment.attempts.find(
    (attempt) => attempt.isCurrent,
  )?.revisionId;
  const previous = assignment.revisions.find(
    (revision) => revision.revisionId === previousId && !revision.isCurrent,
  );
  return (
    <DataPanel
      title={hideTitle ? undefined : t("m05SubmissionsPrompt")}
      className={
        hideTitle ? "rounded-none border-0 border-t shadow-none" : undefined
      }
    >
      <div className="grid gap-3 p-4">
        {assignment.changedAfterSubmit && current ? (
          <div className="rounded-lg bg-amber-100/70 p-3 text-sm text-amber-950 dark:bg-amber-400/10 dark:text-amber-100">
            <p className="font-medium">{t("m05SubmissionsPromptChanged")}</p>
            {current.changeNote ? (
              <p className="mt-1 wrap-anywhere whitespace-pre-wrap">
                {current.changeNote}
              </p>
            ) : null}
            {previous ? (
              <details className="mt-1">
                <summary className="min-h-11 cursor-pointer py-2.5 font-medium underline underline-offset-2">
                  {t("m05SubmissionsCompare")}
                </summary>
                <p className="mb-2 font-semibold wrap-anywhere">
                  {previous.title}
                </p>
                <PromptBody
                  revision={previous}
                  membershipId={assignment.membershipId}
                />
              </details>
            ) : null}
          </div>
        ) : null}
        {current ? (
          <PromptBody
            revision={current}
            membershipId={assignment.membershipId}
          />
        ) : (
          <p className="text-sm text-muted-foreground">
            {t("m05SubmissionsPromptHidden")}
          </p>
        )}
      </div>
    </DataPanel>
  );
}

export function SubmittedWork({
  attempt,
  membershipId,
  assignment,
}: {
  attempt: StudentAttempt;
  membershipId: string;
  assignment?: StudentAssignment;
}) {
  const labels = useQuizLabels();
  const quiz = assignment?.quizzes?.[attempt.revisionId];
  const review = assignment?.quizReviews?.[attempt.attemptId];
  const answers = assignment?.quizAnswers?.[attempt.attemptId] ?? {};
  const revision = assignment?.revisions.find(
    (r) => r.revisionId === attempt.revisionId,
  );
  const reveal = quiz?.reveal ?? legacyQuizReveal;
  const hidden =
    !quiz || attempt.state === "DRAFT"
      ? null
      : !review
        ? labels.revealWaitMarks[reveal.marks]
        : Object.keys(review.keys).length === 0
          ? labels.revealWaitAnswers[reveal.answers]
          : null;
  return (
    <div className="grid gap-3">
      {hidden && (
        <p className="flex items-start gap-2 rounded-lg border bg-muted/30 px-3 py-2 text-sm text-muted-foreground">
          <EyeOff className="mt-0.5 size-4 shrink-0" aria-hidden />
          {hidden}
        </p>
      )}
      {quiz && (
        <QuizPlayer
          quiz={quiz}
          answers={answers}
          answerKey={review ? (q) => review.keys[q.id] : undefined}
          verdict={
            review
              ? (q) => {
                  const points = review.marks?.[q.id]?.points;
                  if (points == null) return undefined;
                  return points >= q.points
                    ? "correct"
                    : points <= 0
                      ? "wrong"
                      : "partial";
                }
              : undefined
          }
          resolveMedia={(versionId) => {
            const asset = revision?.attachments.find(
              (file) => file.versionId === versionId && file.ready,
            )?.assetId;
            return asset ? memberFileHref(membershipId, asset) : undefined;
          }}
          questionStatus={
            review
              ? (q) => (
                  <ReviewBadge
                    points={review.marks?.[q.id]?.points}
                    max={q.points}
                    unanswered={
                      quizUnanswered(q, answers[q.id]).length ===
                      (q.slots.length || 1)
                    }
                  />
                )
              : undefined
          }
          questionFooter={
            review
              ? (q) => (
                  <ReviewNote
                    solution={formatQuizKey(
                      q,
                      review.keys[q.id] ?? null,
                      labels,
                    )}
                    explanation={
                      review.explanations[q.id] && (
                        <QuestionExplanation
                          question={q}
                          answerKey={review.keys[q.id] ?? null}
                          explanation={review.explanations[q.id]}
                        />
                      )
                    }
                    feedback={review.marks?.[q.id]?.feedback}
                  />
                )
              : undefined
          }
        />
      )}
      {attempt.text ? (
        <p className="text-sm leading-relaxed wrap-anywhere whitespace-pre-wrap">
          {attempt.text}
        </p>
      ) : null}
      {attempt.links.length ? (
        <ul>
          {attempt.links.map((link, i) => (
            <li key={i}>
              <SubmissionLink link={link} />
            </li>
          ))}
        </ul>
      ) : null}
      <SubmissionFiles files={attempt.files} membershipId={membershipId} />
    </div>
  );
}

export function SubmissionHistory({
  assignment,
  timeZone,
}: {
  assignment: StudentAssignment;
  timeZone: string;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const attempts = assignment.attempts.filter(
    (attempt) => attempt.state !== "DRAFT",
  );
  if (!attempts.length) return null;
  return (
    <DataPanel title={t("m05SubmissionsHistory")} className="scroll-mt-20">
      <ul className="divide-y">
        {attempts.map((attempt) => (
          <li key={attempt.attemptId} className="px-4">
            <details
              open={Boolean(attempt.isCurrent && assignment.quizScoring)}
            >
              <summary className="min-h-11 cursor-pointer py-3 text-sm">
                <span className="font-medium">
                  {t("m05SubmissionsAttempt", { number: attempt.number })}
                </span>
                {" · "}
                {t(
                  attempt.isCurrent
                    ? "m05SubmissionsCurrent"
                    : attempt.state === "RETAINED"
                      ? "m05SubmissionsRetained"
                      : "m05SubmissionsEarlier",
                )}
                <span className="ml-2 inline-block">
                  <AssignmentStatus
                    label={attempt.late ? "SUBMITTED_LATE" : "SUBMITTED"}
                  />
                </span>
                <span className="ml-2 text-muted-foreground">
                  {formatDateTime(attempt.submittedAt, locale, timeZone)}
                </span>
              </summary>
              <div className="pb-4 pl-2">
                <SubmittedWork
                  attempt={attempt}
                  membershipId={assignment.membershipId}
                  assignment={assignment}
                />
              </div>
            </details>
          </li>
        ))}
      </ul>
    </DataPanel>
  );
}
