"use client";

import { useId, useState } from "react";
import { useTranslations } from "next-intl";
import {
  choiceQuestion,
  quizPublic,
  quizQuestionOrder,
  slotQuestion,
  type Quiz,
  type QuizAnswers,
  type QuizMarks,
} from "@qllh/domain";
import { PencilLine } from "lucide-react";
import { Button } from "@qllh/ui/components/button";
import { Input } from "@qllh/ui/components/input";
import { cn } from "@qllh/ui/lib/utils";
import { Textarea } from "@qllh/ui/components/textarea";
import { QuizPlayer, formatQuizKey, quizChoices } from "./quiz-player";
import { QuestionExplanation } from "./question-explanation";
import { ReviewBadge } from "./quiz-review";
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
  const [onlyManual, setOnlyManual] = useState(false);
  const [opened, setOpened] = useState<Set<string>>(() => new Set());
  const points = (id: string) => marks[id]?.points ?? automatic[id];
  const order = quizQuestionOrder(quiz);
  const manual = order.filter((q) => automatic[q.id] == null);
  const pending = manual.filter((q) => marks[q.id] === undefined);
  const shown = onlyManual ? manual : order;
  return (
    <div className="grid min-w-0 gap-4">
      <details className="rounded-lg border px-3">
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
      <div className="grid gap-3 rounded-lg border bg-muted/30 p-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          <span>
            <span className="text-muted-foreground">{t.autoScored}: </span>
            <strong className="tabular-nums">
              {order.length - manual.length}
            </strong>
          </span>
          <span>
            <span className="text-muted-foreground">{t.needsGrading}: </span>
            <strong
              className={cn(
                "tabular-nums",
                pending.length > 0 && "text-amber-700 dark:text-amber-300",
              )}
            >
              {pending.length}/{manual.length}
            </strong>
          </span>
          {manual.length > 0 && manual.length < order.length && (
            <label className="ml-auto flex min-h-9 items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="size-4 accent-primary"
                checked={onlyManual}
                onChange={(event) => setOnlyManual(event.target.checked)}
              />
              {t.onlyManual}
            </label>
          )}
        </div>
        {order.length > 1 && (
          <nav aria-label={t.jump} className="flex min-w-0 flex-wrap gap-1.5">
            {order.map((q, index) => {
              const value = points(q.id);
              const tone =
                value == null
                  ? "border-amber-400 bg-amber-50 text-amber-900 dark:bg-amber-400/10 dark:text-amber-100"
                  : value >= q.points
                    ? "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-400/10 dark:text-emerald-200"
                    : value <= 0
                      ? "border-red-300 bg-red-50 text-red-800 dark:border-red-500/40 dark:bg-red-400/10 dark:text-red-200"
                      : "border-amber-300 bg-amber-50 text-amber-900 dark:bg-amber-400/10 dark:text-amber-100";
              return (
                <a
                  key={q.id}
                  href={`#${prefix}-${q.id}`}
                  onClick={() => {
                    if (onlyManual && automatic[q.id] != null)
                      setOnlyManual(false);
                  }}
                  aria-label={`${t.jump} ${index + 1}`}
                  className={cn(
                    "grid size-9 place-items-center rounded-md border text-xs font-semibold tabular-nums outline-none hover:ring-2 hover:ring-primary/30 focus-visible:ring-2 focus-visible:ring-ring",
                    tone,
                  )}
                >
                  {index + 1}
                </a>
              );
            })}
          </nav>
        )}
      </div>
      {shown.map((q) => {
        const index = order.indexOf(q);
        const mark = marks[q.id];
        const automaticPoints = automatic[q.id];
        const displayedPoints = points(q.id);
        const solution = formatQuizKey(q, q.key, t);
        const response = answerText(
          q,
          Object.hasOwn(answers, q.id) ? answers[q.id] : undefined,
          t,
        );
        const isManual = automaticPoints == null;
        const editing =
          Boolean(onChange) &&
          (isManual ||
            opened.has(q.id) ||
            (mark !== undefined &&
              (mark.points !== automaticPoints ||
                mark.feedback.trim() !== "")));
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
        const setPoints = (value: number) =>
          change({ points: Math.max(0, Math.min(q.points, value)) });
        return (
          <section
            id={`${prefix}-${q.id}`}
            key={q.id}
            className={cn(
              "grid min-w-0 scroll-mt-24 gap-3 rounded-xl border bg-card p-3 sm:p-4",
              isManual &&
                displayedPoints == null &&
                "border-amber-300 dark:border-amber-500/50",
            )}
          >
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="rounded-md bg-primary/10 px-2 py-0.5 text-xs font-semibold tabular-nums text-primary">
                {t.questionNumber} {index + 1}
              </span>
              <span className="text-xs text-muted-foreground">
                {t.kinds[q.kind]} · {isManual ? t.manual : t.automatic}
              </span>
              <span className="ml-auto">
                <ReviewBadge
                  points={displayedPoints}
                  max={q.points}
                  unanswered={!response}
                />
              </span>
            </div>
            <h3 className="font-medium whitespace-pre-wrap wrap-anywhere">
              {q.kind === "BLANKS"
                ? q.prompt.replace(/\{\{\d+\}\}/gu, "____")
                : q.prompt}
            </h3>
            <dl className="grid min-w-0 gap-px overflow-hidden rounded-lg border bg-border sm:grid-cols-2">
              <div className="min-w-0 bg-card p-2.5">
                <dt className="text-xs font-semibold text-muted-foreground">
                  {text("m05GradingWork")}
                </dt>
                <dd
                  className={cn(
                    "mt-1 text-sm whitespace-pre-wrap wrap-anywhere",
                    !response && "text-muted-foreground italic",
                  )}
                >
                  {response || text("m05GradingUnanswered")}
                </dd>
              </div>
              <div className="min-w-0 bg-muted/35 p-2.5">
                <dt className="text-xs font-semibold text-muted-foreground">
                  {t.solution}
                </dt>
                <dd className="mt-1 text-sm whitespace-pre-wrap wrap-anywhere">
                  {solution || (q.key ? "—" : t.manualSolution)}
                </dd>
              </div>
            </dl>
            {q.explanation && (
              <details className="text-sm">
                <summary className="cursor-pointer font-medium text-muted-foreground">
                  {t.explanationQuestion}
                </summary>
                <QuestionExplanation
                  question={q}
                  answerKey={q.key}
                  explanation={q.explanation}
                />
              </details>
            )}
            {onChange && !editing && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                <span>
                  {text("m05GradingAutoPoints")} ·{" "}
                  {(automaticPoints ?? 0) / 100}/{q.points / 100}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="min-h-9"
                  onClick={() => setOpened(new Set(opened).add(q.id))}
                >
                  <PencilLine aria-hidden />
                  {t.adjustMark}
                </Button>
              </div>
            )}
            {editing && onChange ? (
              <div className="grid min-w-0 gap-3 rounded-lg bg-muted/30 p-3">
                <div className="flex flex-wrap items-end gap-2">
                  <label className="grid gap-1 text-sm font-medium">
                    {t.points}
                    <span className="flex items-center gap-1.5">
                      <Input
                        type="number"
                        inputMode="decimal"
                        className="h-10 w-24 bg-background"
                        min={0}
                        max={q.points / 100}
                        step={0.01}
                        placeholder="—"
                        value={
                          displayedPoints == null ? "" : displayedPoints / 100
                        }
                        onChange={(e) => {
                          if (!e.target.value && automaticPoints == null) {
                            const rest = { ...marks };
                            delete rest[q.id];
                            onChange(rest);
                          } else if (e.target.value) {
                            setPoints(Math.round(Number(e.target.value) * 100));
                          } else if (automaticPoints != null) {
                            change({ points: automaticPoints });
                          }
                        }}
                      />
                      <span className="text-sm font-normal text-muted-foreground tabular-nums">
                        / {q.points / 100}
                      </span>
                    </span>
                  </label>
                  <div className="flex gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="min-h-10"
                      onClick={() => setPoints(0)}
                    >
                      0
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="min-h-10"
                      onClick={() => setPoints(q.points)}
                    >
                      {t.fullMarks}
                    </Button>
                  </div>
                </div>
                <label className="grid min-w-0 gap-1 text-sm font-medium">
                  {t.feedback}
                  <Textarea
                    rows={2}
                    maxLength={10_000}
                    className="bg-background font-normal"
                    placeholder={
                      !mark && automaticPoints == null
                        ? t.scoreFirst
                        : t.feedbackPlaceholder
                    }
                    value={mark?.feedback ?? ""}
                    disabled={!mark && automaticPoints == null}
                    onChange={(e) => change({ feedback: e.target.value })}
                  />
                </label>
                {!correcting &&
                  automaticPoints != null &&
                  mark &&
                  automaticPoints !== mark.points && (
                    <label className="grid min-w-0 gap-1 text-sm font-medium">
                      {t.reason}
                      <Input
                        className="bg-background font-normal"
                        value={mark?.reason ?? ""}
                        maxLength={2000}
                        onChange={(e) => change({ reason: e.target.value })}
                      />
                    </label>
                  )}
              </div>
            ) : !onChange && mark?.feedback ? (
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
