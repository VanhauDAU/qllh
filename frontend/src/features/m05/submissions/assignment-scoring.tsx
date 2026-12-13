"use client";

import { useLocale, useTranslations } from "next-intl";
import { ChevronDown } from "lucide-react";
import { useQuizLabels } from "../quiz/labels";
import type { StudentAssignment } from "./submissions-api";

export function AssignmentScoring({
  assignment,
}: {
  assignment: StudentAssignment;
}) {
  const locale = useLocale();
  const t = useTranslations();
  const labels = useQuizLabels();
  const current = assignment.revisions.find((revision) => revision.isCurrent);
  if (!current) return null;

  const quiz = assignment.quizScoring;
  const score = quiz?.maxScore ?? current.maxScore;
  const points =
    score === null ? null : new Intl.NumberFormat(locale).format(Number(score));
  const rule = quiz
    ? {
        FIRST: labels.scoreFirstRule,
        HIGHEST: labels.scoreHighestRule,
        LAST: labels.scoreLastRule,
      }[quiz.result]
    : null;
  const questions = assignment.quizzes?.[current.revisionId]?.questions;
  // For timed quizzes, keep the guide generic until the student has opened the questions.
  const kinds = questions ? new Set(questions.map(({ kind }) => kind)) : null;
  const scoringRules = [
    (!kinds || kinds.has("TRUE_FALSE") || kinds.has("SINGLE")) &&
      labels.scoreSingleRule,
    (!kinds || kinds.has("MULTIPLE")) && labels.scoreMultipleRule,
    (!kinds || kinds.has("BLANKS") || kinds.has("TABLE")) &&
      labels.scoreBlankRule,
    (!kinds || kinds.has("SHORT") || kinds.has("REWRITE")) &&
      labels.scoreWrittenRule,
    (!kinds || kinds.has("ESSAY")) && labels.scoreEssayRule,
    labels.scoreSkippedRule,
  ].filter((item): item is string => typeof item === "string");

  return (
    <details className="group/scoring mb-3 rounded-md border bg-card">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 rounded-md px-4 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
        <span className="font-medium">{labels.scoringTitle}</span>
        {points !== null && (
          <span className="text-muted-foreground">
            {t("m05AssignmentsMaxScore")} {points}
          </span>
        )}
        <ChevronDown
          className="ml-auto size-4 shrink-0 text-muted-foreground group-open/scoring:rotate-180"
          aria-hidden
        />
      </summary>
      <div className="grid gap-2 border-t px-4 py-3 text-sm leading-relaxed">
        {quiz ? (
          <>
            <p>{labels.scoreCreate}</p>
            <dl>
              <dt className="font-medium">{labels.scoreOfficial}</dt>
              <dd className="text-muted-foreground">{rule}</dd>
            </dl>
            <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
              {scoringRules.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            <p className="text-muted-foreground">
              {quiz.returnMode === "AUTO"
                ? labels.scoreAutoReturn
                : labels.scoreTeacherReturn}
            </p>
          </>
        ) : (
          <p>
            {current.gradeMode === "PASS_FAIL"
              ? labels.scorePassFailRule
              : current.gradeMode === "FEEDBACK_ONLY"
                ? labels.scoreFeedbackRule
                : labels.scoreManualRule}{" "}
            {labels.scoreTeacherReturn}
          </p>
        )}
      </div>
    </details>
  );
}
