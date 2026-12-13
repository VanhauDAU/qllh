"use client";

import { useId, useState, type ReactNode } from "react";
import { Check, Minus, X } from "lucide-react";
import { Button } from "@qllh/ui/components/button";
import {
  choiceQuestion,
  quizSections,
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

type QuizSection = {
  group: PublicQuiz["groups"][number] | null;
  questions: Question[];
};

export function QuizPlayer({
  quiz,
  answers,
  onChange,
  resolveMedia,
  disabled,
  pinProgress = false,
  progressAside,
  progressFooter,
  questionStatus,
  questionFooter,
  answerKey,
  verdict,
}: {
  quiz: PublicQuiz;
  answers: QuizAnswers;
  onChange?: (answers: QuizAnswers) => void;
  resolveMedia?: ResolveMedia;
  disabled?: boolean;
  pinProgress?: boolean;
  progressAside?: ReactNode;
  /** Cuối khung tiến độ (ví dụ nút nộp bài trên màn hình rộng). */
  progressFooter?: ReactNode;
  /** Nhãn ở góc câu khi xem lại (đúng/sai, điểm). */
  questionStatus?: (q: Question) => ReactNode;
  /** Nội dung dưới câu khi xem lại (đáp án, lời giải, nhận xét). */
  questionFooter?: (q: Question) => ReactNode;
  /** Đáp án để tô phương án đúng/sai khi xem lại (chỉ khi được phép xem). */
  answerKey?: (q: Question) => QuizQuestion["key"] | undefined;
  /** Kết quả câu khi chưa được xem đáp án: tô phương án đã chọn theo đúng/sai. */
  verdict?: (q: Question) => Verdict | undefined;
}) {
  const labels = useQuizLabels();
  const navId = useId();
  const [page, setPage] = useState(0);
  const onePage = onChange !== undefined && quiz.assessment?.layout === "ONE";
  const sections: QuizSection[] = quizSections(quiz);
  const order = sections.flatMap(({ questions }) => questions);
  const numberOf = new Map(order.map((q, index) => [q.id, index + 1]));
  const complete = (q: Question) =>
    quizUnanswered(q, Object.hasOwn(answers, q.id) ? answers[q.id] : undefined)
      .length === 0;
  const finished = order.filter(complete).length;
  const current = Math.min(page, Math.max(order.length - 1, 0));
  const showProgress = !!onChange && order.length > 0;
  const splitLayout = pinProgress && showProgress;
  const visible = (q: Question) => !onePage || order[current]?.id === q.id;
  const goTo = (index: number) => {
    setPage(index);
    requestAnimationFrame(() =>
      document
        .getElementById(`${navId}-${order[index]?.id}`)
        ?.scrollIntoView({ block: "start", behavior: "smooth" }),
    );
  };
  const renderQuestion = (q: Question) => (
    <QuestionInput
      key={q.id}
      q={q}
      anchor={`${navId}-${q.id}`}
      number={numberOf.get(q.id) ?? 0}
      value={Object.hasOwn(answers, q.id) ? answers[q.id] : undefined}
      disabled={Boolean(disabled)}
      readOnly={!onChange}
      onChange={(answer) => onChange?.({ ...answers, [q.id]: answer })}
      resolveMedia={resolveMedia}
      status={questionStatus?.(q)}
      footer={questionFooter?.(q)}
      answerKey={answerKey?.(q) ?? undefined}
      verdict={verdict?.(q)}
    />
  );
  return (
    <div
      className={cn(
        "grid min-w-0 gap-4",
        splitLayout &&
          "lg:grid-cols-[minmax(0,1fr)_15rem] lg:items-start lg:gap-6",
      )}
    >
      {showProgress && (
        <section
          aria-labelledby={`${navId}-progress`}
          className={cn(
            "grid min-w-0 gap-2.5 rounded-xl border bg-card p-3",
            splitLayout &&
              "sticky top-2 z-[12] shadow-xs lg:col-start-2 lg:row-start-1 lg:max-h-[calc(100dvh-2rem)] lg:overflow-y-auto lg:p-4",
          )}
        >
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 text-sm">
            <h3 id={`${navId}-progress`} className="font-semibold">
              {labels.progress}
            </h3>
            <span className="tabular-nums text-muted-foreground">
              {finished}/{order.length} {labels.complete.toLowerCase()}
            </span>
            {progressAside && (
              <div className={cn(splitLayout && "lg:basis-full")}>
                {progressAside}
              </div>
            )}
          </div>
          <div
            className="h-1.5 overflow-hidden rounded-full bg-muted"
            role="progressbar"
            aria-labelledby={`${navId}-progress`}
            aria-valuemin={0}
            aria-valuemax={order.length}
            aria-valuenow={finished}
          >
            <div
              className="h-full rounded-full bg-primary transition-[width]"
              style={{
                width: `${order.length ? (finished / order.length) * 100 : 0}%`,
              }}
            />
          </div>
          {order.length > 1 && (
            <nav
              aria-label={labels.jump}
              className={cn(
                "flex gap-1.5",
                splitLayout
                  ? "min-w-0 overflow-x-auto pb-1 lg:grid lg:grid-cols-5 lg:overflow-visible lg:pb-0"
                  : "flex-wrap",
              )}
            >
              {order.map((q, index) => {
                const done = complete(q);
                const active = onePage && index === current;
                return (
                  <button
                    key={q.id}
                    type="button"
                    aria-current={active ? "step" : undefined}
                    aria-label={`${labels.jump} ${index + 1} · ${done ? labels.complete : labels.missing}`}
                    onClick={() => goTo(index)}
                    className={cn(
                      "grid size-9 shrink-0 place-items-center rounded-md border text-xs font-semibold tabular-nums outline-none transition-colors hover:border-primary focus-visible:ring-2 focus-visible:ring-ring",
                      splitLayout && "lg:size-auto lg:h-9",
                      active
                        ? "border-primary bg-primary text-primary-foreground"
                        : done
                          ? "border-primary/30 bg-primary/10 text-primary"
                          : "bg-background text-muted-foreground",
                    )}
                  >
                    {index + 1}
                  </button>
                );
              })}
            </nav>
          )}
          {progressFooter}
        </section>
      )}
      <div
        className={cn(
          "grid min-w-0 content-start gap-4",
          splitLayout && "lg:col-start-1 lg:row-start-1",
        )}
      >
        {sections.map((section, index) => {
          const questions = section.questions.filter(visible);
          if (!questions.length) return null;
          if (!section.group)
            return (
              <div key={`q-${questions[0]!.id}`} className="grid min-w-0">
                {questions.map(renderQuestion)}
              </div>
            );
          const first = numberOf.get(section.questions[0]!.id) ?? 0;
          const last = first + section.questions.length - 1;
          return (
            <section
              key={`${section.group.id}-${index}`}
              className="grid min-w-0 gap-3 rounded-xl border border-primary/20 bg-primary/[0.03] p-2.5 sm:p-3"
            >
              <div className="grid gap-2 rounded-lg bg-card px-3 py-3 sm:px-4">
                <p className="text-xs font-semibold text-primary">
                  {labels.questionNumber}{" "}
                  {first === last ? first : `${first}–${last}`}
                </p>
                {section.group.title && (
                  <h3 className="font-semibold wrap-anywhere">
                    {section.group.title}
                  </h3>
                )}
                {section.group.passage && (
                  <p className="leading-relaxed whitespace-pre-wrap wrap-anywhere">
                    {section.group.passage}
                  </p>
                )}
                <QuizMedia media={section.group.media} resolve={resolveMedia} />
              </div>
              {questions.map(renderQuestion)}
            </section>
          );
        })}
        {onePage && order.length > 1 && (
          <div className="flex items-center justify-between gap-2">
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              disabled={current === 0}
              onClick={() => goTo(current - 1)}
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
              variant={current === order.length - 1 ? "outline" : "default"}
              className="min-h-11"
              disabled={current === order.length - 1}
              onClick={() => goTo(current + 1)}
            >
              {labels.nextQuestion}
            </Button>
          </div>
        )}
        {!order.length && (
          <p className="text-sm text-muted-foreground">{labels.noQuestions}</p>
        )}
      </div>
    </div>
  );
}

export type Verdict = "correct" | "wrong" | "partial";
const verdictTone: Record<Verdict, string> = {
  correct:
    "border-emerald-400 bg-emerald-50 dark:border-emerald-500/50 dark:bg-emerald-400/10",
  wrong: "border-red-300 bg-red-50 dark:border-red-500/50 dark:bg-red-400/10",
  partial:
    "border-amber-300 bg-amber-50 dark:border-amber-500/40 dark:bg-amber-400/10",
};

function QuestionInput({
  q,
  anchor,
  number,
  value,
  disabled,
  readOnly,
  onChange,
  resolveMedia,
  status,
  footer,
  answerKey,
  verdict,
}: {
  q: Question;
  anchor: string;
  number: number;
  value?: QuizAnswers[string];
  disabled: boolean;
  readOnly: boolean;
  onChange: (answer: QuizAnswers[string]) => void;
  resolveMedia?: ResolveMedia;
  status?: ReactNode;
  footer?: ReactNode;
  answerKey?: QuizQuestion["key"];
  verdict?: Verdict;
}) {
  const labels = useQuizLabels();
  const id = useId();
  const wordBank = q.kind === "BLANKS" ? quizWordBank(q) : [];
  const locked = disabled || readOnly;
  // Xem lại: chữ vẫn rõ như lúc làm, chỉ không sửa được.
  const fieldClass = readOnly
    ? "disabled:opacity-100 read-only:bg-muted/30 read-only:focus-visible:ring-0"
    : "";
  const setSlot = (slotId: string, text: string) =>
    onChange({ slots: { ...value?.slots, [slotId]: text } });
  const slotInput = (slot: Question["slots"][number], inline = false) => (
    <label
      key={slot.id}
      className={
        inline
          ? "inline-flex max-w-full items-center align-baseline"
          : "grid max-w-sm min-w-24 gap-1"
      }
    >
      <span className={inline ? "sr-only" : "text-sm text-muted-foreground"}>
        {labels.slots} {slot.label}
      </span>
      {wordBank.length > 0 && !readOnly ? (
        <select
          className={cn(
            "min-h-9 max-w-full rounded-md border bg-background px-2 text-sm",
            inline && "mx-1 w-32",
          )}
          disabled={locked}
          value={value?.slots?.[slot.id] ?? ""}
          onChange={(event) => setSlot(slot.id, event.target.value)}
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
          className={cn(
            "h-9",
            inline && "mx-1 inline-flex w-28 px-2",
            fieldClass,
          )}
          maxLength={2000}
          disabled={disabled}
          readOnly={readOnly}
          value={value?.slots?.[slot.id] ?? ""}
          onChange={(event) => setSlot(slot.id, event.target.value)}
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
      className="grid min-w-0 scroll-mt-36 gap-3 rounded-xl border bg-card p-4 shadow-xs sm:p-5 lg:scroll-mt-5"
    >
      <legend className="sr-only">
        {labels.questionNumber} {number}
      </legend>
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
        <span className="rounded-md bg-primary/10 px-2 py-0.5 text-xs font-semibold tabular-nums text-primary">
          {labels.questionNumber} {number}
        </span>
        <span className="text-xs text-muted-foreground">
          {labels.askKinds[q.kind]}
        </span>
        <span className="ml-auto flex items-center gap-2 text-xs tabular-nums text-muted-foreground">
          {status}
          {!status && (
            <span>
              {q.points / 100} {labels.points.toLowerCase()}
            </span>
          )}
        </span>
      </div>
      <div
        id={`${id}-prompt`}
        className="text-[15px] leading-relaxed font-medium whitespace-pre-wrap wrap-anywhere"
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
          {quizChoices(q, labels).map((choice, index) => {
            const picked = value?.choices ?? [];
            const checked = picked.includes(choice.id);
            const correct = answerKey?.choices.includes(choice.id);
            // Dấu bên phải phương án: đáp án đúng, hoặc kết quả phương án đã chọn.
            const mark: Verdict | undefined = answerKey
              ? correct
                ? "correct"
                : checked
                  ? "wrong"
                  : undefined
              : checked
                ? verdict
                : undefined;
            return (
              <label
                key={choice.id}
                className={cn(
                  "flex min-h-11 min-w-0 items-start gap-2.5 rounded-lg border px-3 py-2.5 text-sm leading-snug outline-none transition-colors has-focus-visible:ring-2 has-focus-visible:ring-ring",
                  !answerKey &&
                    !verdict &&
                    "has-checked:border-primary/60 has-checked:bg-primary/8",
                  !answerKey && checked && verdict && verdictTone[verdict],
                  answerKey &&
                    correct &&
                    "border-emerald-400 bg-emerald-50 dark:border-emerald-500/50 dark:bg-emerald-400/10",
                  answerKey &&
                    checked &&
                    !correct &&
                    "border-red-300 bg-red-50 dark:border-red-500/50 dark:bg-red-400/10",
                  locked
                    ? "cursor-default"
                    : "cursor-pointer hover:border-primary/40",
                )}
              >
                <input
                  type={q.kind === "MULTIPLE" ? "checkbox" : "radio"}
                  name={id}
                  aria-describedby={`${id}-prompt`}
                  className="mt-0.5 size-4 shrink-0 accent-primary disabled:opacity-100"
                  checked={checked}
                  disabled={locked}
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
                {q.kind !== "TRUE_FALSE" && (
                  <span
                    aria-hidden
                    className="w-4 shrink-0 text-[13px] leading-5 font-semibold text-muted-foreground"
                  >
                    {String.fromCharCode(65 + index)}.
                  </span>
                )}
                <span className="min-w-0 flex-1 wrap-anywhere">
                  {choice.text}
                </span>
                {mark && (
                  <span
                    className={cn(
                      "inline-flex shrink-0 items-center gap-1 text-xs font-medium",
                      mark === "correct"
                        ? "text-emerald-700 dark:text-emerald-300"
                        : mark === "wrong"
                          ? "text-red-700 dark:text-red-300"
                          : "text-amber-800 dark:text-amber-200",
                    )}
                  >
                    {mark === "correct" ? (
                      <Check className="size-4" aria-hidden />
                    ) : mark === "wrong" ? (
                      <X className="size-4" aria-hidden />
                    ) : (
                      <Minus className="size-4" aria-hidden />
                    )}
                    <span className={cn(!checked && "sr-only sm:not-sr-only")}>
                      {mark === "correct"
                        ? checked
                          ? labels.yourCorrectChoice
                          : labels.correctChoice
                        : mark === "wrong"
                          ? labels.yourWrongChoice
                          : labels.yourChoice}
                    </span>
                  </span>
                )}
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
                className={cn("min-h-10 min-w-24", fieldClass)}
                maxLength={2000}
                disabled={disabled}
                readOnly={readOnly}
                aria-label={`${rowLabel} · ${columnLabel}${!q.table && slot.label ? ` · ${slot.label}` : ""}`}
                value={value?.slots?.[slot.id] ?? ""}
                onChange={(event) => setSlot(slot.id, event.target.value)}
              />
            );
          }}
        />
      ) : slotQuestion(q.kind) ? (
        q.slots.some((slot) => !used.has(slot.id)) && (
          <div className="flex flex-wrap gap-3">
            {q.slots
              .filter((slot) => !used.has(slot.id))
              .map((slot) => slotInput(slot))}
          </div>
        )
      ) : (
        <Textarea
          aria-label={labels.yourAnswer}
          aria-describedby={`${id}-prompt`}
          placeholder={readOnly ? undefined : labels.answerPlaceholder}
          className={cn("text-base!", fieldClass)}
          rows={q.kind === "ESSAY" ? 5 : 2}
          value={value?.text ?? ""}
          disabled={disabled}
          readOnly={readOnly}
          maxLength={
            q.kind === "ESSAY" || (value?.text && value.text.length > 2000)
              ? 20_000
              : 2000
          }
          onChange={(event) => onChange({ text: event.target.value })}
        />
      )}
      {footer}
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
