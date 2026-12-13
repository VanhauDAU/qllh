"use client";

import { useId } from "react";
import { useTranslations } from "next-intl";
import {
  choiceQuestion,
  quizPublic,
  slotQuestion,
  type Quiz,
  type QuizAnswers,
  type QuizMarks,
} from "@qllh/domain";
import { Input } from "@qllh/ui/components/input";
import { Textarea } from "@qllh/ui/components/textarea";
import { QuizPlayer, formatQuizKey, quizChoices } from "./quiz-player";
import { QuestionExplanation } from "./question-explanation";
import { useQuizLabels } from "./labels";

function answerText(
  question: Quiz["questions"][number],
  answer: QuizAnswers[string] | undefined,
  labels: ReturnType<typeof useQuizLabels>,
) {
  if (choiceQuestion(question.kind))
    return quizChoices(question, labels)
      .filter(({ id }) => answer?.choices?.includes(id))
      .map(({ text }) => text)
      .join(" · ");
  if (slotQuestion(question.kind))
    return question.slots
      .map(({ id, label }) => `${label}: ${answer?.slots?.[id]?.trim() || "—"}`)
      .join("\n");
  return answer?.text?.trim();
}

export function QuizGrading({
  quiz,
  answers,
  marks,
  automatic,
  correcting,
  onChange,
  resolveMedia,
}: {
  quiz: Quiz;
  answers: QuizAnswers;
  marks: QuizMarks;
  automatic: Record<string, number | null>;
  correcting: boolean;
  onChange?: (marks: QuizMarks) => void;
  resolveMedia?: (versionId: string) => string | undefined;
}) {
  const t = useQuizLabels();
  const text = useTranslations();
  const prefix = useId();
  const points = (id: string) => marks[id]?.points ?? automatic[id];
  return (
    <div className="grid min-w-0 gap-4">
      <details className="rounded-md border px-3">
        <summary className="min-h-11 cursor-pointer py-3 text-sm font-medium">
          {text("m05GradingFullWork")}
        </summary>
        <div className="pb-3">
          <QuizPlayer
            quiz={quizPublic(quiz)}
            answers={answers}
            resolveMedia={resolveMedia}
          />
        </div>
      </details>
      {quiz.questions.length > 1 && (
        <nav aria-label={t.jump} className="flex min-w-0 flex-wrap gap-1.5">
          {quiz.questions.map((q, index) => (
            <a
              key={q.id}
              href={`#${prefix}-${index}`}
              aria-label={`${t.jump} ${index + 1}`}
              className="grid size-9 place-items-center rounded-sm border bg-muted/35 text-xs font-semibold tabular-nums hover:border-primary focus-visible:ring-2 focus-visible:ring-ring"
            >
              {index + 1}
            </a>
          ))}
        </nav>
      )}
      {quiz.questions.map((q, index) => {
        const mark = marks[q.id];
        const automaticPoints = automatic[q.id];
        const displayedPoints = points(q.id);
        const solution = formatQuizKey(q, q.key, t);
        const response = answerText(
          q,
          Object.hasOwn(answers, q.id) ? answers[q.id] : undefined,
          t,
        );
        const change = (patch: Partial<QuizMarks[string]>) =>
          onChange?.({
            ...marks,
            [q.id]: {
              points: displayedPoints ?? 0,
              feedback: mark?.feedback ?? "",
              reason: mark?.reason ?? "",
              ...patch,
            },
          });
        return (
          <section
            id={`${prefix}-${index}`}
            key={q.id}
            className="grid min-w-0 scroll-mt-24 gap-3 rounded-md border p-3 sm:p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>
                {t.questionNumber} {index + 1} · {t.kinds[q.kind]}
              </span>
              <span className="font-medium tabular-nums">
                {displayedPoints == null
                  ? t.manualPending
                  : `${displayedPoints / 100} / ${q.points / 100}`}
              </span>
            </div>
            <h3 className="font-semibold whitespace-pre-wrap wrap-anywhere">
              {q.kind === "BLANKS"
                ? q.prompt.replace(/\{\{\d+\}\}/gu, "____")
                : q.prompt}
            </h3>
            <dl className="grid min-w-0 gap-px overflow-hidden rounded-sm border bg-border sm:grid-cols-2">
              <div className="min-w-0 bg-card p-2.5">
                <dt className="text-xs font-semibold text-muted-foreground">
                  {text("m05GradingWork")}
                </dt>
                <dd className="mt-1 text-sm whitespace-pre-wrap wrap-anywhere">
                  {response || text("m05GradingUnanswered")}
                </dd>
              </div>
              <div className="min-w-0 bg-muted/35 p-2.5">
                <dt className="text-xs font-semibold text-muted-foreground">
                  {t.solution}
                </dt>
                <dd className="mt-1 text-sm whitespace-pre-wrap wrap-anywhere">
                  {solution || (q.key ? "—" : t.manual)}
                </dd>
              </div>
            </dl>
            {q.explanation && (
              <details className="text-sm">
                <summary className="cursor-pointer font-medium">
                  {t.explanationQuestion}
                </summary>
                <QuestionExplanation
                  question={q}
                  answerKey={q.key}
                  explanation={q.explanation}
                />
              </details>
            )}
            {automaticPoints != null && (
              <p className="text-xs text-muted-foreground">
                {text("m05GradingAutoPoints")} · {automaticPoints / 100}/
                {q.points / 100}
              </p>
            )}
            {onChange ? (
              <div className="grid min-w-0 gap-2 sm:grid-cols-[6.75rem_minmax(0,1fr)]">
                <label className="grid gap-1 self-start text-sm">
                  {t.points} / {q.points / 100}
                  <Input
                    type="number"
                    min={0}
                    max={q.points / 100}
                    step={0.01}
                    value={displayedPoints == null ? "" : displayedPoints / 100}
                    onChange={(e) => {
                      if (!e.target.value && automaticPoints == null) {
                        const rest = { ...marks };
                        delete rest[q.id];
                        onChange(rest);
                      } else if (e.target.value) {
                        change({
                          points: Math.max(
                            0,
                            Math.min(
                              q.points,
                              Math.round(Number(e.target.value) * 100),
                            ),
                          ),
                        });
                      } else if (automaticPoints != null) {
                        change({ points: automaticPoints });
                      }
                    }}
                  />
                </label>
                <label className="grid min-w-0 gap-1 text-sm">
                  {t.feedback}
                  <Textarea
                    rows={2}
                    maxLength={10_000}
                    value={mark?.feedback ?? ""}
                    disabled={!mark && automaticPoints == null}
                    onChange={(e) => change({ feedback: e.target.value })}
                  />
                </label>
                {!correcting &&
                  automaticPoints != null &&
                  mark &&
                  automaticPoints !== mark.points && (
                    <label className="grid min-w-0 gap-1 text-sm sm:col-span-2">
                      {t.reason}
                      <Input
                        value={mark?.reason ?? ""}
                        maxLength={2000}
                        onChange={(e) => change({ reason: e.target.value })}
                      />
                    </label>
                  )}
              </div>
            ) : mark?.feedback ? (
              <p className="text-sm whitespace-pre-wrap wrap-anywhere">
                {mark.feedback}
              </p>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}
