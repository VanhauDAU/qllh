"use client";

import { useId, useRef, useState } from "react";
import { ChevronDown, Plus, Settings2, Trash2 } from "lucide-react";
import {
  choiceQuestion,
  quizKinds,
  slotQuestion,
  type Quiz,
  type QuizQuestion,
} from "@qllh/domain";
import { Button } from "@qllh/ui/components/button";
import { Input } from "@qllh/ui/components/input";
import { Textarea } from "@qllh/ui/components/textarea";
import { cn } from "@qllh/ui/lib/utils";
import type { AssignmentFileView } from "../assignments/types";
import { useQuizLabels } from "./labels";
import { MediaEditor } from "./media-editor";
import { PointsField } from "./points-field";
import { BlankEditor } from "./blank-editor";
import { TableEditor } from "./table-editor";
import { ExplanationEditor } from "./question-explanation";
import { quizChoices } from "./quiz-player";

const fieldLabel = "grid min-w-0 gap-1.5 text-sm font-medium";
const selectStyle =
  "min-h-10 min-w-0 rounded-md border bg-background px-2 text-sm";

const newKey = (): NonNullable<QuizQuestion["key"]> => ({
  choices: [],
  accepted: {},
  caseSensitive: true,
});
const newOption = () => ({ id: crypto.randomUUID(), text: "" });

export function createQuestion(kind: QuizQuestion["kind"]): QuizQuestion {
  return {
    id: crypto.randomUUID(),
    kind,
    prompt: "",
    points: kind === "TABLE" ? 0 : 100,
    groupId: null,
    media: [],
    choices:
      kind === "SINGLE" || kind === "MULTIPLE"
        ? [newOption(), newOption()]
        : [],
    slots: [],
    ...(kind === "TABLE"
      ? { table: { rowLabels: ["", ""], columnLabels: ["", ""], cells: [] } }
      : {}),
    key: kind === "ESSAY" ? null : newKey(),
  };
}

function ChoiceEditor({
  q,
  onChange,
}: {
  q: QuizQuestion;
  onChange: (q: QuizQuestion) => void;
}) {
  const t = useQuizLabels();
  const radioName = useId();
  const inputs = useRef(new Map<string, HTMLInputElement>());
  const key = q.key ?? newKey();
  const multiple = q.kind === "MULTIPLE";
  const boolean = q.kind === "TRUE_FALSE";
  const options = quizChoices(q, t);
  function choose(id: string, checked: boolean) {
    const next = !multiple
      ? [id]
      : checked
        ? [...key.choices, id]
        : key.choices.filter((value) => value !== id);
    onChange({ ...q, key: { ...key, choices: next } });
  }

  function addOption() {
    if (q.choices.length >= 12) return;
    const option = newOption();
    onChange({ ...q, choices: [...q.choices, option] });
    requestAnimationFrame(() => inputs.current.get(option.id)?.focus());
  }

  return (
    <fieldset className="grid min-w-0 gap-2">
      <legend className="mb-1 text-sm font-semibold">{t.correct}</legend>
      {!boolean && (
        <p className="text-xs text-muted-foreground">
          {multiple ? t.markMany : t.markOne}
        </p>
      )}
      <div className={cn("grid gap-2", boolean && "grid-cols-2")}>
        {options.map((option, index) => {
          const checked = key.choices.includes(option.id);
          if (boolean)
            return (
              <label
                key={option.id}
                className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg border px-3 text-sm font-medium has-checked:border-primary/60 has-checked:bg-primary/8"
              >
                <input
                  type="radio"
                  name={radioName}
                  checked={checked}
                  className="size-4 accent-primary"
                  onChange={() => choose(option.id, true)}
                  aria-label={`${t.correct} · ${option.text}`}
                />
                {option.text}
              </label>
            );

          const letter = String.fromCharCode(65 + index);
          return (
            <div
              key={option.id}
              className={cn(
                "grid min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-1 rounded-lg border p-1",
                checked && "border-primary/60 bg-primary/8",
              )}
            >
              <label className="flex size-10 items-center justify-center rounded-md hover:bg-muted">
                <input
                  type={multiple ? "checkbox" : "radio"}
                  name={multiple ? undefined : radioName}
                  checked={checked}
                  onChange={(event) => choose(option.id, event.target.checked)}
                  className="size-4 accent-primary"
                  aria-label={`${t.correct} · ${letter}`}
                />
              </label>
              <label className="flex min-w-0 items-center gap-2">
                <span
                  aria-hidden
                  className="shrink-0 text-xs font-semibold text-muted-foreground"
                >
                  {letter}
                </span>
                <Input
                  ref={(node) => {
                    if (node) inputs.current.set(option.id, node);
                    else inputs.current.delete(option.id);
                  }}
                  aria-label={`${t.option} ${letter}`}
                  placeholder={t.optionPlaceholder}
                  className="min-w-0 border-transparent bg-background/75 shadow-none focus:border-input"
                  value={option.text}
                  maxLength={2000}
                  onChange={(event) =>
                    onChange({
                      ...q,
                      choices: q.choices.map((item) =>
                        item.id === option.id
                          ? { ...item, text: event.target.value }
                          : item,
                      ),
                    })
                  }
                  onKeyDown={(event) => {
                    if (event.key !== "Enter" || event.nativeEvent.isComposing)
                      return;
                    event.preventDefault();
                    const next = q.choices[index + 1];
                    if (next) inputs.current.get(next.id)?.focus();
                    else if (option.text.trim()) addOption();
                  }}
                />
              </label>
              {q.choices.length > 2 ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-9 text-muted-foreground"
                  aria-label={`${t.remove} ${t.option.toLowerCase()} ${letter}`}
                  onClick={() =>
                    onChange({
                      ...q,
                      choices: q.choices.filter(
                        (item) => item.id !== option.id,
                      ),
                      key: {
                        ...key,
                        choices: key.choices.filter((id) => id !== option.id),
                      },
                    })
                  }
                >
                  <Trash2 className="size-4" aria-hidden />
                </Button>
              ) : (
                <span className="w-2" />
              )}
            </div>
          );
        })}
      </div>
      {!boolean && q.choices.length < 12 && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="min-h-10 w-fit px-2 text-primary"
          onClick={addOption}
        >
          <Plus aria-hidden />
          {t.addOption}
        </Button>
      )}
    </fieldset>
  );
}

function AcceptedAnswers({
  values,
  onChange,
  context,
}: {
  values: string[];
  onChange: (values: string[]) => void;
  context?: string;
}) {
  const t = useQuizLabels();
  const hint = useId();
  return (
    <label className={fieldLabel}>
      {t.answerHeading}
      <Textarea
        rows={2}
        className="min-h-16 resize-y"
        value={values.join("\n")}
        maxLength={20_000}
        aria-label={context ? `${t.answerHeading} · ${context}` : undefined}
        aria-describedby={hint}
        onChange={(event) =>
          onChange(
            event.target.value
              .split("\n")
              .slice(0, 20)
              .map((line) => line.slice(0, 2000)),
          )
        }
        onBlur={(event) => {
          const trimmed = event.target.value
            .split("\n")
            .map((line) => line.trim())
            .filter(Boolean);
          if (trimmed.join("\n") !== event.target.value) onChange(trimmed);
        }}
      />
      <span id={hint} className="text-xs font-normal text-muted-foreground">
        {t.alternativesHint}
      </span>
    </label>
  );
}

export function QuestionEditor({
  q,
  groups,
  files,
  attachmentAnchor,
  onChange,
}: {
  q: QuizQuestion;
  groups: Quiz["groups"];
  files: AssignmentFileView[];
  attachmentAnchor: string;
  onChange: (q: QuizQuestion) => void;
}) {
  const t = useQuizLabels();
  const [optionsOpen, setOptionsOpen] = useState(
    q.media.some((m) => m.kind === "IMAGE" && !m.alt.trim()),
  );
  const optionsId = useId();
  const writing = q.kind === "SHORT" || q.kind === "REWRITE";
  const slots = slotQuestion(q.kind);
  const patch = (fields: Partial<QuizQuestion>) =>
    onChange({ ...q, ...fields });

  function changeKind(kind: QuizQuestion["kind"]) {
    if (kind === q.kind) return;
    if (
      q.kind === "TABLE" &&
      q.table &&
      [
        ...q.table.rowLabels,
        ...q.table.columnLabels,
        ...q.table.cells.map(({ text }) => text),
      ].some((text) => text.trim()) &&
      !window.confirm(t.tableChangeConfirm)
    )
      return;
    const isChoice = kind === "SINGLE" || kind === "MULTIPLE";
    const wasChoice = q.kind === "SINGLE" || q.kind === "MULTIPLE";
    if (isChoice && wasChoice) {
      patch({
        kind,
        key: {
          ...(q.key ?? newKey()),
          choices:
            kind === "SINGLE"
              ? (q.key?.choices.slice(0, 1) ?? [])
              : (q.key?.choices ?? []),
        },
      });
      return;
    }
    if (slotQuestion(kind) && slots) {
      patch({
        kind,
        table: undefined,
        ...(kind === "TABLE"
          ? {
              prompt: q.prompt.replace(/\{\{\d+\}\}/gu, "____"),
              wordBank: undefined,
              key: q.key ? { ...q.key, blankDraft: undefined } : null,
            }
          : {}),
        slots: q.slots.map((slot, index) =>
          kind === "TABLE"
            ? {
                ...slot,
                row: Math.floor(index / 10) + 1,
                column: (index % 10) + 1,
              }
            : slot,
        ),
      });
      return;
    }
    if ((kind === "SHORT" || kind === "REWRITE") && writing) {
      patch({ kind });
      return;
    }
    const hasAnswers =
      q.key?.choices.length ||
      q.choices.some((option) => option.text.trim()) ||
      Object.values(q.key?.accepted ?? {}).some((values) =>
        values.some((answer) => answer.trim()),
      );
    if (hasAnswers && !window.confirm(t.changeTypeConfirm)) return;
    const next = createQuestion(kind);
    patch({
      kind,
      points: kind === "TABLE" ? next.points : q.points || 100,
      wordBank: undefined,
      choices: next.choices,
      table: next.table,
      slots: next.slots,
      key: next.key,
    });
  }

  return (
    <div className="grid min-w-0 gap-4">
      {q.kind === "BLANKS" ? (
        <BlankEditor q={q} onChange={onChange} />
      ) : (
        <div
          className={cn(
            "grid items-start gap-2",
            !slots &&
              "grid-cols-[minmax(0,1fr)_5rem] sm:grid-cols-[minmax(0,1fr)_7rem]",
          )}
        >
          <label className={fieldLabel}>
            {t.prompt}
            <Textarea
              value={q.prompt}
              rows={2}
              maxLength={30_000}
              placeholder={t.promptPlaceholder}
              className="min-h-20 resize-y bg-background text-base leading-relaxed"
              onChange={(event) => patch({ prompt: event.target.value })}
            />
          </label>
          {!slots && (
            <PointsField
              value={q.points}
              onChange={(points) => patch({ points })}
            />
          )}
        </div>
      )}
      {choiceQuestion(q.kind) && <ChoiceEditor q={q} onChange={onChange} />}
      {q.kind === "TABLE" && <TableEditor question={q} onChange={onChange} />}
      {writing && (
        <fieldset className="grid gap-2">
          <legend className="sr-only">{t.questionGrading}</legend>
          <div className="flex flex-wrap gap-1.5">
            <Button
              type="button"
              variant={q.key ? "secondary" : "outline"}
              size="sm"
              aria-pressed={Boolean(q.key)}
              onClick={() => {
                if (!q.key) patch({ key: newKey() });
              }}
            >
              {t.byKey}
            </Button>
            <Button
              type="button"
              variant={!q.key ? "secondary" : "outline"}
              size="sm"
              aria-pressed={!q.key}
              onClick={() => {
                if (
                  q.key &&
                  (!q.key.accepted.text?.some((value) => value.trim()) ||
                    window.confirm(t.changeTypeConfirm))
                )
                  patch({ key: null });
              }}
            >
              {t.manual}
            </Button>
          </div>
          {q.key && (
            <AcceptedAnswers
              values={q.key.accepted.text ?? []}
              onChange={(values) =>
                patch({
                  key: {
                    ...(q.key ?? newKey()),
                    accepted: { ...q.key?.accepted, text: values },
                  },
                })
              }
            />
          )}
        </fieldset>
      )}
      <ExplanationEditor
        question={q}
        onChange={(explanation) => patch({ explanation })}
      />
      <div className="border-t">
        <button
          type="button"
          className="flex min-h-11 w-full items-center gap-2 rounded-md text-left text-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          aria-expanded={optionsOpen}
          aria-controls={optionsId}
          onClick={() => setOptionsOpen(!optionsOpen)}
        >
          <Settings2 className="size-4" aria-hidden />
          {t.questionOptions}
          {q.media.length > 0 && (
            <span className="rounded-full bg-muted px-2 py-0.5 text-xs tabular-nums">
              {q.media.length}
            </span>
          )}
          <ChevronDown
            className={cn("ml-auto size-4", optionsOpen && "rotate-180")}
            aria-hidden
          />
        </button>
        <div id={optionsId} hidden={!optionsOpen}>
          {optionsOpen && (
            <div className="grid gap-3 rounded-lg bg-muted/30 p-3">
              <div className="grid gap-2 sm:grid-cols-2">
                <label className={fieldLabel}>
                  {t.type}
                  <select
                    className={selectStyle}
                    value={q.kind}
                    onChange={(event) =>
                      changeKind(event.target.value as QuizQuestion["kind"])
                    }
                  >
                    {quizKinds.map((kind) => (
                      <option key={kind} value={kind}>
                        {t.kinds[kind]}
                      </option>
                    ))}
                  </select>
                </label>
                {groups.length > 0 && (
                  <label className={fieldLabel}>
                    {t.group}
                    <select
                      className={selectStyle}
                      value={q.groupId ?? ""}
                      onChange={(event) =>
                        patch({ groupId: event.target.value || null })
                      }
                    >
                      <option value="">{t.noGroup}</option>
                      {groups.map((g, index) => (
                        <option key={g.id} value={g.id}>
                          {g.title || `${t.group} ${index + 1}`}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
              {q.key && (writing || slots) && (
                <label className="flex min-h-9 items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="size-4 accent-primary"
                    checked={q.key.caseSensitive}
                    onChange={(event) =>
                      patch({
                        key: {
                          ...(q.key ?? newKey()),
                          caseSensitive: event.target.checked,
                        },
                      })
                    }
                  />
                  {t.matchCase}
                </label>
              )}
              <MediaEditor
                media={q.media}
                files={files}
                attachmentAnchor={attachmentAnchor}
                onChange={(media) => patch({ media })}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
