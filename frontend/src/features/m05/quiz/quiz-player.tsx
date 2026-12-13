"use client";

import { useId, useState, type ReactNode } from "react";
import { Button } from "@qllh/ui/components/button";
import {
  choiceQuestion,
  quizUnanswered,
  quizTableFor,
  quizWordBank,
  slotQuestion,
  type PublicQuiz,
  type QuizAnswers,
  type QuizQuestion,
} from "@qllh/domain";
import { cn } from "@qllh/ui/lib/utils";
import { Input } from "@qllh/ui/components/input";
import { Textarea } from "@qllh/ui/components/textarea";
import { useQuizLabels } from "./labels";
import { QuizTableGrid } from "./table-grid";

type Question = PublicQuiz["questions"][number];
type ResolveMedia = (versionId: string) => string | undefined;

export function quizChoices(
  q: Question,
  labels: ReturnType<typeof useQuizLabels>,
) {
  return q.kind === "TRUE_FALSE"
    ? [
        { id: "TRUE", text: labels.true },
        { id: "FALSE", text: labels.false },
      ]
    : q.choices;
}

export function QuizMedia({
  media,
  resolve,
}: {
  media: Question["media"];
  resolve?: ResolveMedia;
}) {
  const labels = useQuizLabels();
  return media.map((file) => {
    const src = resolve?.(file.versionId);
    if (!src) return null;
    return file.kind === "IMAGE" ? (
      <img
        key={file.versionId}
        src={src}
        alt={file.alt}
        loading="lazy"
        className="max-h-80 max-w-full rounded-md object-contain"
      />
    ) : (
      <audio
        key={file.versionId}
        src={src}
        controls
        preload="none"
        aria-label={labels.audio}
        className="w-full max-w-md"
      />
    );
  });
}

export function QuizPlayer({
  quiz,
  answers,
  onChange,
  resolveMedia,
  disabled,
  pinProgress = false,
  progressAside,
}: {
  quiz: PublicQuiz;
  answers: QuizAnswers;
  onChange?: (answers: QuizAnswers) => void;
  resolveMedia?: ResolveMedia;
  disabled?: boolean;
  pinProgress?: boolean;
  progressAside?: ReactNode;
}) {
  const labels = useQuizLabels();
  const navId = useId();
  const [page, setPage] = useState(0);
  const onePage = onChange !== undefined && quiz.assessment?.layout === "ONE";
  const groups = [
    { id: null, title: "", passage: "", media: [] },
    ...quiz.groups,
  ];
  const order = groups.flatMap((group) =>
    quiz.questions.filter((question) => question.groupId === group.id),
  );
  const complete = (q: Question) =>
    quizUnanswered(q, Object.hasOwn(answers, q.id) ? answers[q.id] : undefined)
      .length === 0;
  const finished = order.filter(complete).length;
  const current = Math.min(page, Math.max(order.length - 1, 0));
  const showProgress = !!onChange && order.length > 0;
  const splitLayout = pinProgress && showProgress;
  return (
    <div
      className={cn(
        "grid min-w-0 gap-4",
        splitLayout &&
          "lg:grid-cols-[minmax(0,1fr)_16rem] lg:items-start lg:gap-6",
      )}
    >
      {showProgress && (
        <section
          aria-labelledby={`${navId}-progress`}
          className={cn(
            "grid min-w-0 gap-2 border p-3",
            splitLayout
              ? "sticky top-2 z-[12] rounded-md bg-card lg:col-start-2 lg:row-start-1 lg:max-h-[calc(100dvh-2rem)] lg:overflow-y-auto lg:p-4"
              : "rounded-md bg-muted/35",
          )}
        >
          <div
            className={cn(
              "flex flex-wrap items-baseline justify-between gap-1 text-sm",
              splitLayout && "lg:grid lg:justify-stretch lg:gap-1.5",
            )}
          >
            <h3 id={`${navId}-progress`} className="font-semibold">
              {labels.progress}
            </h3>
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="tabular-nums text-muted-foreground">
                {finished}/{order.length} {labels.complete.toLowerCase()}
              </span>
              {progressAside}
            </div>
          </div>
          <progress
            className="h-2 w-full accent-primary"
            aria-labelledby={`${navId}-progress`}
            value={finished}
            max={order.length}
          />
          {order.length > 1 && (
            <nav
              aria-label={labels.jump}
              className={cn(
                "flex gap-1.5",
                splitLayout
                  ? "min-w-0 overflow-x-auto px-1 pb-1 lg:grid lg:grid-cols-5 lg:overflow-visible"
                  : "flex-wrap",
              )}
            >
              {order.map((q, index) => {
                const done = complete(q);
                if (onePage)
                  return (
                    <Button
                      key={q.id}
                      type="button"
                      size="sm"
                      variant={
                        index === current
                          ? "default"
                          : done
                            ? "secondary"
                            : "outline"
                      }
                      className={cn(
                        "size-10 shrink-0 rounded-sm",
                        splitLayout && "lg:size-auto lg:min-h-9",
                      )}
                      aria-current={index === current ? "step" : undefined}
                      aria-label={`${labels.jump} ${index + 1} · ${done ? labels.complete : labels.missing}`}
                      onClick={() => setPage(index)}
                    >
                      {index + 1}
                    </Button>
                  );
                return (
                  <a
                    key={q.id}
                    href={`#${navId}-${q.id}`}
                    aria-label={`${labels.jump} ${index + 1} · ${done ? labels.complete : labels.missing}`}
                    className={cn(
                      "grid min-h-9 min-w-9 shrink-0 place-items-center rounded-sm border px-1 text-xs font-semibold tabular-nums outline-none hover:border-primary focus-visible:ring-2 focus-visible:ring-ring",
                      splitLayout && "lg:min-w-0",
                      done
                        ? "border-primary/25 bg-primary/10 text-primary"
                        : "bg-card text-muted-foreground",
                    )}
                  >
                    {index + 1}
                  </a>
                );
              })}
            </nav>
          )}
        </section>
      )}
      <div
        className={cn(
          "grid min-w-0 content-start gap-4",
          splitLayout && "lg:col-start-1 lg:row-start-1",
        )}
      >
        {groups.map((group) => {
          const questions = order.filter(
            (question) =>
              question.groupId === group.id &&
              (!onePage || order[current]?.id === question.id),
          );
          return (
            questions.length > 0 && (
              <section
                key={group.id ?? "ungrouped"}
                className="grid min-w-0 gap-3"
              >
                {group.id && (
                  <div className="grid gap-2 border-l-2 border-primary/40 bg-muted/35 px-3 py-2 sm:px-4">
                    <h3 className="font-semibold">{group.title}</h3>
                    <p className="whitespace-pre-wrap wrap-anywhere">
                      {group.passage}
                    </p>
                    <QuizMedia media={group.media} resolve={resolveMedia} />
                  </div>
                )}
                {questions.map((q) => (
                  <QuestionInput
                    key={q.id}
                    q={q}
                    anchor={`${navId}-${q.id}`}
                    number={order.indexOf(q) + 1}
                    value={
                      Object.hasOwn(answers, q.id) ? answers[q.id] : undefined
                    }
                    disabled={disabled || !onChange}
                    onChange={(answer) =>
                      onChange?.({ ...answers, [q.id]: answer })
                    }
                    resolveMedia={resolveMedia}
                  />
                ))}
              </section>
            )
          );
        })}
        {onePage && order.length > 1 && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={current === 0}
              onClick={() => setPage(current - 1)}
            >
              {labels.previousQuestion}
            </Button>
            <span
              aria-live="polite"
              className="text-sm tabular-nums text-muted-foreground"
            >
              {current + 1}/{order.length}
            </span>
            <Button
              type="button"
              variant="outline"
              disabled={current === order.length - 1}
              onClick={() => setPage(current + 1)}
            >
              {labels.nextQuestion}
            </Button>
          </div>
        )}
        {!order.length && (
          <p className="text-sm text-muted-foreground">{labels.questions}</p>
        )}
      </div>
    </div>
  );
}

function QuestionInput({
  q,
  anchor,
  number,
  value,
  disabled,
  onChange,
  resolveMedia,
}: {
  q: Question;
  anchor: string;
  number: number;
  value?: QuizAnswers[string];
  disabled: boolean;
  onChange: (answer: QuizAnswers[string]) => void;
  resolveMedia?: ResolveMedia;
}) {
  const labels = useQuizLabels();
  const id = useId();
  const wordBank = q.kind === "BLANKS" ? quizWordBank(q) : [];
  const slotInput = (slot: Question["slots"][number], inline = false) => (
    <label
      key={slot.id}
      className={
        inline
          ? "inline-flex max-w-full items-center align-middle"
          : "grid min-w-24 gap-1"
      }
    >
      <span className={inline ? "sr-only" : "text-sm text-muted-foreground"}>
        {slot.label}
      </span>
      {wordBank.length > 0 ? (
        <select
          className={cn(
            "max-w-full rounded-md border bg-background px-2 py-1 text-sm",
            inline && "mx-1 w-32",
          )}
          disabled={disabled}
          value={value?.slots?.[slot.id] ?? ""}
          onChange={(event) =>
            onChange({
              slots: { ...value?.slots, [slot.id]: event.target.value },
            })
          }
        >
          <option value="">—</option>
          {wordBank.map((word) => (
            <option key={word} value={word}>
              {word}
            </option>
          ))}
        </select>
      ) : (
        <Input
          className={inline ? "mx-1 inline-flex w-28" : ""}
          maxLength={2000}
          disabled={disabled}
          value={value?.slots?.[slot.id] ?? ""}
          onChange={(event) =>
            onChange({
              slots: { ...value?.slots, [slot.id]: event.target.value },
            })
          }
        />
      )}
    </label>
  );
  const used = new Set<string>();
  const inPrompt =
    q.kind === "BLANKS"
      ? q.prompt.split(/(\{\{\d+\}\})/u).map((part, index) => {
          const token = /^\{\{(\d+)\}\}$/u.exec(part);
          const slot = token ? q.slots[Number(token[1]) - 1] : undefined;
          if (!slot || used.has(slot.id)) return part;
          used.add(slot.id);
          return <span key={index}>{slotInput(slot, true)}</span>;
        })
      : q.prompt;
  const table = q.kind === "TABLE" ? quizTableFor(q) : null;
  return (
    <fieldset
      id={anchor}
      disabled={disabled}
      className="grid min-w-0 scroll-mt-36 gap-3 rounded-md border bg-card p-3 sm:p-4 lg:scroll-mt-5"
    >
      <legend className="px-1 text-xs font-medium text-muted-foreground sm:text-sm">
        {number}. {labels.kinds[q.kind]} · {q.points / 100} {labels.points}
      </legend>
      <div
        id={`${id}-prompt`}
        className="font-medium leading-relaxed whitespace-pre-wrap wrap-anywhere"
      >
        {inPrompt}
      </div>
      <QuizMedia media={q.media} resolve={resolveMedia} />
      {choiceQuestion(q.kind) ? (
        <div
          className={cn(
            "grid min-w-0 gap-2",
            q.kind === "TRUE_FALSE" ? "grid-cols-2" : "sm:grid-cols-2",
          )}
        >
          {quizChoices(q, labels).map((choice) => {
            const picked = value?.choices ?? [];
            const checked = picked.includes(choice.id);
            return (
              <label
                key={choice.id}
                className="flex min-h-11 min-w-0 items-start gap-2.5 rounded-sm border px-2.5 py-2 text-sm leading-snug outline-none has-checked:border-primary/60 has-checked:bg-primary/8 has-focus-visible:ring-2 has-focus-visible:ring-ring has-disabled:cursor-default"
              >
                <input
                  type={q.kind === "MULTIPLE" ? "checkbox" : "radio"}
                  name={id}
                  aria-describedby={`${id}-prompt`}
                  className="mt-0.5 size-4 shrink-0 accent-primary"
                  checked={checked}
                  onChange={() =>
                    onChange({
                      choices:
                        q.kind !== "MULTIPLE"
                          ? [choice.id]
                          : checked
                            ? picked.filter((item) => item !== choice.id)
                            : [...picked, choice.id],
                    })
                  }
                />
                <span className="min-w-0 wrap-anywhere">{choice.text}</span>
              </label>
            );
          })}
        </div>
      ) : table ? (
        <QuizTableGrid
          table={table}
          caption={labels.tableTitle}
          column={(column, label) => (
            <span className="block px-1">
              {label || `${labels.column} ${column}`}
            </span>
          )}
          row={(row, label) => (
            <span className="block px-1">
              {label || `${labels.row} ${row}`}
            </span>
          )}
          cell={(row, column) => {
            const slot = q.slots.find(
              (item) => item.row === row && item.column === column,
            );
            if (!slot) {
              const text = table.cells.find(
                (item) => item.row === row && item.column === column,
              )?.text;
              return (
                <span className="block px-1.5 whitespace-pre-wrap wrap-anywhere">
                  {text || "—"}
                </span>
              );
            }
            const rowLabel = table.rowLabels[row - 1] || `${labels.row} ${row}`;
            const columnLabel =
              table.columnLabels[column - 1] || `${labels.column} ${column}`;
            return (
              <Input
                className="min-h-10 min-w-24"
                maxLength={2000}
                disabled={disabled}
                aria-label={`${rowLabel} · ${columnLabel}${!q.table && slot.label ? ` · ${slot.label}` : ""}`}
                value={value?.slots?.[slot.id] ?? ""}
                onChange={(event) =>
                  onChange({
                    slots: { ...value?.slots, [slot.id]: event.target.value },
                  })
                }
              />
            );
          }}
        />
      ) : slotQuestion(q.kind) ? (
        q.slots
          .filter((slot) => !used.has(slot.id))
          .map((slot) => slotInput(slot))
      ) : (
        <Textarea
          aria-label={labels.yourAnswer}
          aria-describedby={`${id}-prompt`}
          rows={q.kind === "ESSAY" ? 5 : 2}
          value={value?.text ?? ""}
          maxLength={
            q.kind === "ESSAY" || (value?.text && value.text.length > 2000)
              ? 20_000
              : 2000
          }
          onChange={(event) => onChange({ text: event.target.value })}
        />
      )}
    </fieldset>
  );
}

export function formatQuizKey(
  q: Question,
  key: QuizQuestion["key"],
  labels: ReturnType<typeof useQuizLabels>,
) {
  if (!key) return "";
  if (choiceQuestion(q.kind))
    return quizChoices(q, labels)
      .filter(({ id }) => key.choices.includes(id))
      .map(({ text }) => text)
      .join(" · ");
  if (slotQuestion(q.kind))
    return q.slots
      .map(
        ({ id, label }) => `${label}: ${(key.accepted[id] ?? []).join(" / ")}`,
      )
      .join(" · ");
  return (key.accepted.text ?? []).join(" / ");
}
