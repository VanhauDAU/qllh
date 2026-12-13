"use client";

import { useId, useState } from "react";
import {
  AudioLines,
  CheckSquare,
  ChevronDown,
  CircleCheck,
  CircleDot,
  FileSpreadsheet,
  ListPlus,
  NotebookPen,
  PenLine,
  Table2,
  TextCursorInput,
  Type,
} from "lucide-react";
import {
  choiceQuestion,
  quizKinds,
  quizQuestionProblems,
  quizTotal,
  slotQuestion,
  type Quiz,
  type QuizQuestion,
} from "@qllh/domain";
import { Button } from "@qllh/ui/components/button";
import { Input } from "@qllh/ui/components/input";
import { Textarea } from "@qllh/ui/components/textarea";
import type { AssignmentFileView } from "../assignments/types";
import { useQuizLabels } from "./labels";
import { quizChoices } from "./quiz-player";
import { WorkbookDialog, type WorkbookPreview } from "./workbook-dialog";
export type { WorkbookPreview } from "./workbook-dialog";

const control = "min-h-10 min-w-0 rounded-md border bg-background px-2 text-sm";
const label = "grid min-w-0 gap-1 text-sm";
const freshKey = () => ({ choices: [], accepted: {}, caseSensitive: true });
const makeChoice = () => ({ id: crypto.randomUUID(), text: "" });

function newQuestion(kind: QuizQuestion["kind"]): QuizQuestion {
  return {
    id: crypto.randomUUID(),
    kind,
    prompt: "",
    points: 100,
    groupId: null,
    media: [],
    choices: ["SINGLE", "MULTIPLE"].includes(kind)
      ? [makeChoice(), makeChoice()]
      : [],
    slots: [],
    key: kind === "ESSAY" ? null : freshKey(),
  };
}

function move<T>(items: T[], from: number, offset: number) {
  const result = [...items];
  const to = from + offset;
  if (to < 0 || to >= items.length) return result;
  [result[from], result[to]] = [result[to]!, result[from]!];
  return result;
}

function OrderActions({
  name,
  index,
  length,
  onMove,
  onCopy,
  onRemove,
}: {
  name: string;
  index: number;
  length: number;
  onMove: (offset: number) => void;
  onCopy: () => void;
  onRemove: () => void;
}) {
  const t = useQuizLabels();
  return (
    <div className="flex flex-wrap gap-1">
      <Button
        variant="ghost"
        type="button"
        size="sm"
        disabled={!index}
        aria-label={`${t.up} ${name}`}
        onClick={() => onMove(-1)}
      >
        {t.up}
      </Button>
      <Button
        variant="ghost"
        type="button"
        size="sm"
        disabled={index + 1 >= length}
        aria-label={`${t.down} ${name}`}
        onClick={() => onMove(1)}
      >
        {t.down}
      </Button>
      <Button
        variant="ghost"
        type="button"
        size="sm"
        aria-label={`${t.duplicate} ${name}`}
        onClick={onCopy}
      >
        {t.duplicate}
      </Button>
      <Button
        variant="ghost"
        type="button"
        size="sm"
        aria-label={`${t.remove} ${name}`}
        onClick={onRemove}
      >
        {t.remove}
      </Button>
    </div>
  );
}

function MediaEditor({
  media,
  files,
  onChange,
}: {
  media: QuizQuestion["media"];
  files: AssignmentFileView[];
  onChange: (media: QuizQuestion["media"]) => void;
}) {
  const t = useQuizLabels();
  const options = files.filter(
    (f) =>
      f.fileState === "READY" &&
      (f.version.group === "IMAGE" || f.version.group === "AUDIO"),
  );
  return (
    <div className="grid gap-2">
      <label className={label}>
        {t.media}
        <select
          className={control}
          value=""
          disabled={!options.length || media.length >= 10}
          onChange={(event) => {
            const file = options.find(
              (f) => f.versionId === event.target.value,
            );
            if (
              file &&
              (file.version.group === "IMAGE" || file.version.group === "AUDIO")
            )
              onChange([
                ...media,
                {
                  versionId: file.versionId,
                  kind: file.version.group,
                  alt: "",
                },
              ]);
          }}
        >
          <option value="">—</option>
          {options
            .filter((f) => !media.some((m) => m.versionId === f.versionId))
            .map((file) => (
              <option key={file.versionId} value={file.versionId}>
                {file.name}
              </option>
            ))}
        </select>
      </label>
      {!options.length && (
        <p className="text-xs text-muted-foreground">{t.mediaHint}</p>
      )}
      {media.map((file) => (
        <div
          key={file.versionId}
          className="flex flex-wrap items-center gap-2 rounded-md border p-2"
        >
          <span className="text-sm">
            {options.find((candidate) => candidate.versionId === file.versionId)
              ?.name ?? file.versionId}
          </span>
          {file.kind === "IMAGE" && (
            <label className={label}>
              {t.alt}
              <Input
                value={file.alt}
                maxLength={300}
                onChange={(event) =>
                  onChange(
                    media.map((item) =>
                      item.versionId === file.versionId
                        ? { ...item, alt: event.target.value }
                        : item,
                    ),
                  )
                }
              />
            </label>
          )}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() =>
              onChange(
                media.filter((item) => item.versionId !== file.versionId),
              )
            }
          >
            {t.remove}
          </Button>
        </div>
      ))}
    </div>
  );
}

function QuestionEditor({
  q,
  quiz,
  files,
  onChange,
}: {
  q: QuizQuestion;
  quiz: Quiz;
  files: AssignmentFileView[];
  onChange: (q: QuizQuestion) => void;
}) {
  const t = useQuizLabels();
  const key = q.key;
  const autoText = q.kind === "SHORT" || q.kind === "REWRITE";
  const set = (patch: Partial<QuizQuestion>) => onChange({ ...q, ...patch });
  const accepted = (id: string) => (
    <label className={label}>
      {t.accepted}
      <Textarea
        rows={2}
        maxLength={20_000}
        value={key?.accepted[id]?.join("\n") ?? ""}
        onChange={(event) =>
          set({
            key: {
              ...(key ?? freshKey()),
              accepted: {
                ...key?.accepted,
                [id]: event.target.value.split("\n").slice(0, 20),
              },
            },
          })
        }
      />
    </label>
  );
  return (
    <div className="grid min-w-0 gap-3">
      <div className="grid gap-2 sm:grid-cols-2">
        <label className={label}>
          {t.type}
          <select
            className={control}
            value={q.kind}
            onChange={(event) => {
              const kind = event.target.value as QuizQuestion["kind"];
              set({
                kind,
                choices: ["SINGLE", "MULTIPLE"].includes(kind)
                  ? [makeChoice(), makeChoice()]
                  : [],
                slots: [],
                key: kind === "ESSAY" ? null : freshKey(),
              });
            }}
          >
            {quizKinds.map((kind) => (
              <option key={kind} value={kind}>
                {t.kinds[kind]}
              </option>
            ))}
          </select>
        </label>
        <label className={label}>
          {t.group}
          <select
            className={control}
            value={q.groupId ?? ""}
            onChange={(event) => set({ groupId: event.target.value || null })}
          >
            <option value="">{t.noGroup}</option>
            {quiz.groups.map((g, index) => (
              <option key={g.id} value={g.id}>
                {g.title || `${t.group} ${index + 1}`}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className={label}>
        {t.prompt}
        <Textarea
          value={q.prompt}
          rows={3}
          maxLength={30_000}
          onChange={(event) => set({ prompt: event.target.value })}
        />
      </label>
      {q.kind === "BLANKS" && (
        <p className="text-xs text-muted-foreground">{t.blankHint}</p>
      )}
      {!slotQuestion(q.kind) && (
        <label className={label}>
          {t.points}
          <Input
            type="number"
            min={0.01}
            max={1000}
            step={0.01}
            value={q.points / 100}
            onChange={(event) =>
              set({
                points: Math.min(
                  100_000,
                  Math.max(0, Math.round(Number(event.target.value) * 100)),
                ),
              })
            }
          />
        </label>
      )}
      <MediaEditor
        media={q.media}
        files={files}
        onChange={(media) => set({ media })}
      />
      {choiceQuestion(q.kind) && (
        <div className="grid gap-2">
          {quizChoices(q, t).map((option, index) => (
            <div
              key={option.id}
              className="flex min-w-0 flex-wrap items-end gap-2"
            >
              {q.kind === "TRUE_FALSE" ? (
                <span className="min-w-24 text-sm">{option.text}</span>
              ) : (
                <label className={`${label} flex-1`}>
                  {t.option} {index + 1}
                  <Input
                    value={option.text}
                    maxLength={2000}
                    onChange={(event) =>
                      set({
                        choices: q.choices.map((item) =>
                          item.id === option.id
                            ? { ...item, text: event.target.value }
                            : item,
                        ),
                      })
                    }
                  />
                </label>
              )}
              <label className="flex min-h-10 items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="accent-primary"
                  checked={key?.choices.includes(option.id) ?? false}
                  aria-label={`${t.correct} ${option.text || index + 1}`}
                  onChange={(event) => {
                    const old = key?.choices ?? [];
                    const choices = event.target.checked
                      ? q.kind === "MULTIPLE"
                        ? [...old, option.id]
                        : [option.id]
                      : old.filter((id) => id !== option.id);
                    set({ key: { ...(key ?? freshKey()), choices } });
                  }}
                />
                {t.correct}
              </label>
              {q.kind !== "TRUE_FALSE" && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={q.choices.length <= 2}
                  aria-label={`${t.remove} ${t.option} ${index + 1}`}
                  onClick={() =>
                    set({
                      choices: q.choices.filter(
                        (item) => item.id !== option.id,
                      ),
                      key: {
                        ...(key ?? freshKey()),
                        choices: (key?.choices ?? []).filter(
                          (id) => id !== option.id,
                        ),
                      },
                    })
                  }
                >
                  {t.remove}
                </Button>
              )}
            </div>
          ))}
          {q.kind !== "TRUE_FALSE" && (
            <Button
              type="button"
              variant="outline"
              disabled={q.choices.length >= 12}
              onClick={() => set({ choices: [...q.choices, makeChoice()] })}
            >
              {t.addOption}
            </Button>
          )}
        </div>
      )}
      {slotQuestion(q.kind) && (
        <div className="grid gap-3">
          {q.slots.map((slot, index) => {
            const changeSlot = (patch: Partial<typeof slot>) => {
              const slots = q.slots.map((old) =>
                old.id === slot.id ? { ...old, ...patch } : old,
              );
              set({
                slots,
                points: slots.reduce((total, item) => total + item.points, 0),
              });
            };
            return (
              <div key={slot.id} className="grid gap-2 rounded-md border p-2">
                <div className="grid gap-2 sm:grid-cols-2">
                  <label className={label}>
                    {t.label} {index + 1}
                    <Input
                      value={slot.label}
                      maxLength={300}
                      onChange={(e) => changeSlot({ label: e.target.value })}
                    />
                  </label>
                  <label className={label}>
                    {t.points}
                    <Input
                      type="number"
                      min={0.01}
                      max={1000}
                      step={0.01}
                      value={slot.points / 100}
                      onChange={(e) =>
                        changeSlot({
                          points: Math.min(
                            100_000,
                            Math.max(
                              0,
                              Math.round(Number(e.target.value) * 100),
                            ),
                          ),
                        })
                      }
                    />
                  </label>
                  {q.kind === "TABLE" && (
                    <>
                      <label className={label}>
                        {t.row}
                        <Input
                          type="number"
                          min={1}
                          max={20}
                          value={slot.row}
                          onChange={(e) =>
                            changeSlot({
                              row: Math.max(
                                1,
                                Math.min(
                                  20,
                                  Math.trunc(Number(e.target.value)),
                                ),
                              ),
                            })
                          }
                        />
                      </label>
                      <label className={label}>
                        {t.column}
                        <Input
                          type="number"
                          min={1}
                          max={10}
                          value={slot.column}
                          onChange={(e) =>
                            changeSlot({
                              column: Math.max(
                                1,
                                Math.min(
                                  10,
                                  Math.trunc(Number(e.target.value)),
                                ),
                              ),
                            })
                          }
                        />
                      </label>
                    </>
                  )}
                </div>
                {accepted(slot.id)}
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    const nextKey = {
                      ...(key ?? freshKey()),
                      accepted: { ...key?.accepted },
                    };
                    delete nextKey.accepted[slot.id];
                    set({
                      slots: q.slots.filter((item) => item.id !== slot.id),
                      points: q.points - slot.points,
                      key: nextKey,
                    });
                  }}
                >
                  {t.remove}
                </Button>
              </div>
            );
          })}
          <Button
            type="button"
            variant="outline"
            disabled={q.slots.length >= 40}
            onClick={() => {
              const index = q.slots.length;
              set({
                slots: [
                  ...q.slots,
                  {
                    id: crypto.randomUUID(),
                    label: `${t.slots} ${index + 1}`,
                    points: 100,
                    row: Math.floor(index / 10) + 1,
                    column: (index % 10) + 1,
                  },
                ],
                points: q.slots.reduce((sum, slot) => sum + slot.points, 100),
              });
            }}
          >
            {t.addSlot}
          </Button>
        </div>
      )}
      {autoText && (
        <label className="flex min-h-9 items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="accent-primary"
            checked={!key}
            onChange={(e) => set({ key: e.target.checked ? null : freshKey() })}
          />
          {t.manual}
        </label>
      )}
      {autoText && key && accepted("text")}
      {key && (autoText || slotQuestion(q.kind)) && (
        <label className="flex min-h-9 items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="accent-primary"
            checked={key.caseSensitive}
            onChange={(e) =>
              set({ key: { ...key, caseSensitive: e.target.checked } })
            }
          />
          {t.caseSensitive}
        </label>
      )}
      {quizQuestionProblems(q).length > 0 && (
        <p className="text-xs text-muted-foreground">{t.invalid}</p>
      )}
    </div>
  );
}

const questionTypes = [
  { kind: "SINGLE", icon: CircleDot, hint: "singleHint" },
  { kind: "TRUE_FALSE", icon: CircleCheck },
  { kind: "MULTIPLE", icon: CheckSquare, hint: "multipleHint" },
  { kind: "BLANKS", icon: TextCursorInput },
  { kind: "SHORT", icon: Type },
  { kind: "ESSAY", icon: NotebookPen, hint: "manualHint" },
  { kind: "TABLE", icon: Table2 },
  { kind: "REWRITE", icon: PenLine },
] as const satisfies ReadonlyArray<{
  kind: QuizQuestion["kind"];
  icon: typeof CircleDot;
  hint?: "singleHint" | "multipleHint" | "manualHint";
}>;

export function QuizAuthor({
  quiz,
  files,
  endpoint,
  onChange,
  onInspect,
  onImport,
}: {
  quiz: Quiz;
  files: AssignmentFileView[];
  endpoint: string;
  onChange: (quiz: Quiz) => void;
  onInspect: (file: File) => Promise<WorkbookPreview | null>;
  onImport: (preview: WorkbookPreview) => Promise<boolean>;
}) {
  const t = useQuizLabels();
  const uid = useId();
  const [activeQuestion, setActiveQuestion] = useState<string | null>(null);
  const [activeGroup, setActiveGroup] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const [workbook, setWorkbook] = useState(false);
  const [creating, setCreating] = useState(false);
  const showTypes = !quiz.questions.length || creating;
  const pending = quiz.questions.filter(
    (q) => quizQuestionProblems(q).length > 0,
  ).length;

  function addQuestion(kind: QuizQuestion["kind"]) {
    const q = newQuestion(kind);
    onChange({ ...quiz, questions: [...quiz.questions, q] });
    setActiveQuestion(q.id);
    setCreating(false);
    requestAnimationFrame(() =>
      document
        .getElementById(`${uid}-${q.id}`)
        ?.querySelector("textarea")
        ?.focus(),
    );
  }

  return (
    <section className="grid min-w-0 gap-3" aria-labelledby={`${uid}-title`}>
      <div className="grid gap-3 sm:flex sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h2
            id={`${uid}-title`}
            className="text-lg font-semibold tracking-tight"
          >
            {t.questions}
          </h2>
          <p className="mt-0.5 text-sm tabular-nums text-muted-foreground">
            {quiz.questions.length} {t.questions.toLowerCase()} ·{" "}
            {t.total.toLowerCase()} {quizTotal(quiz) / 100}
            {pending > 0 && ` · ${t.needsReview} ${pending}`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            onClick={() => setWorkbook(true)}
          >
            <FileSpreadsheet aria-hidden />
            {t.import}
          </Button>
          {quiz.questions.length > 0 && (
            <Button
              type="button"
              className="min-h-11"
              aria-expanded={showTypes}
              aria-controls={`${uid}-types`}
              disabled={quiz.questions.length >= 100}
              onClick={() => setCreating(!creating)}
            >
              <ListPlus aria-hidden />
              {t.addQuestion}
            </Button>
          )}
        </div>
      </div>
      {showTypes && (
        <div
          id={`${uid}-types`}
          className="grid gap-3 rounded-xl border bg-muted/35 p-3 sm:p-4"
        >
          {!quiz.questions.length && (
            <h3 className="text-sm font-semibold">{t.pickType}</h3>
          )}
          <div className="grid grid-cols-2 gap-2 xl:grid-cols-3">
            {questionTypes
              .slice(0, more ? questionTypes.length : 6)
              .map((choice) => {
                const Icon = choice.icon;
                return (
                  <button
                    type="button"
                    key={choice.kind}
                    disabled={quiz.questions.length >= 100}
                    onClick={() => addQuestion(choice.kind)}
                    className="flex min-h-16 min-w-0 items-start gap-2 rounded-lg border bg-card p-2.5 text-left shadow-xs outline-none hover:border-primary/50 hover:bg-primary/5 focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 sm:items-center"
                  >
                    <span className="grid size-7 shrink-0 place-items-center rounded-md bg-primary/10 text-primary">
                      <Icon className="size-4" aria-hidden />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-sm leading-snug font-medium wrap-anywhere">
                        {t.kinds[choice.kind]}
                      </span>
                      {"hint" in choice && (
                        <span className="mt-0.5 block text-xs leading-snug text-muted-foreground">
                          {t[choice.hint]}
                        </span>
                      )}
                    </span>
                  </button>
                );
              })}
          </div>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="min-h-10 justify-self-start"
            aria-expanded={more}
            onClick={() => setMore(!more)}
          >
            <ChevronDown aria-hidden className={more ? "rotate-180" : ""} />
            {t.moreTypes}
          </Button>
        </div>
      )}
      {quiz.groups.map((group, index) => {
        const edit = activeGroup === group.id;
        const change = (patch: Partial<typeof group>) =>
          onChange({
            ...quiz,
            groups: quiz.groups.map((item) =>
              item.id === group.id ? { ...item, ...patch } : item,
            ),
          });
        const name = `${t.group} ${index + 1}`;
        return (
          <section
            key={group.id}
            className="grid min-w-0 overflow-hidden rounded-xl border bg-muted/25"
          >
            <button
              type="button"
              className="flex min-h-12 min-w-0 items-center gap-2 px-3 py-2 text-left outline-none hover:bg-muted/70 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              aria-expanded={edit}
              aria-controls={`${uid}-${group.id}`}
              onClick={() => setActiveGroup(edit ? null : group.id)}
            >
              <AudioLines
                className="size-4 shrink-0 text-primary"
                aria-hidden
              />
              <span className="min-w-0 flex-1 truncate text-sm font-semibold">
                {group.title || t.noPassage}
              </span>
              <ChevronDown
                aria-hidden
                className={`size-4 shrink-0 ${edit ? "rotate-180" : ""}`}
              />
            </button>
            <div id={`${uid}-${group.id}`} hidden={!edit}>
              {edit && (
                <div className="grid gap-3 border-t p-3">
                  <OrderActions
                    name={name}
                    index={index}
                    length={quiz.groups.length}
                    onMove={(offset) =>
                      onChange({
                        ...quiz,
                        groups: move(quiz.groups, index, offset),
                      })
                    }
                    onCopy={() => {
                      const id = crypto.randomUUID();
                      const copies = quiz.questions.filter(
                        (q) => q.groupId === group.id,
                      );
                      if (
                        quiz.groups.length >= 40 ||
                        quiz.questions.length + copies.length > 100
                      )
                        return;
                      onChange({
                        ...quiz,
                        groups: [...quiz.groups, { ...group, id }],
                        questions: [
                          ...quiz.questions,
                          ...copies.map((q) => ({
                            ...q,
                            id: crypto.randomUUID(),
                            groupId: id,
                          })),
                        ],
                      });
                      setActiveGroup(id);
                    }}
                    onRemove={() =>
                      onChange({
                        ...quiz,
                        groups: quiz.groups.filter(
                          (item) => item.id !== group.id,
                        ),
                        questions: quiz.questions.map((q) =>
                          q.groupId === group.id ? { ...q, groupId: null } : q,
                        ),
                      })
                    }
                  />
                  <label className={label}>
                    {t.title}
                    <Input
                      value={group.title}
                      maxLength={300}
                      onChange={(e) => change({ title: e.target.value })}
                    />
                  </label>
                  <label className={label}>
                    {t.passage}
                    <Textarea
                      value={group.passage}
                      maxLength={30_000}
                      rows={3}
                      onChange={(e) => change({ passage: e.target.value })}
                    />
                  </label>
                  <MediaEditor
                    media={group.media}
                    files={files}
                    onChange={(media) => change({ media })}
                  />
                </div>
              )}
            </div>
          </section>
        );
      })}
      {quiz.questions.map((q, index) => {
        const edit = activeQuestion === q.id;
        const name = `${t.questions} ${index + 1}`;
        const group = quiz.groups.find((g) => g.id === q.groupId);
        const incomplete = quizQuestionProblems(q).length > 0;
        return (
          <section
            key={q.id}
            className="grid min-w-0 overflow-hidden rounded-xl border bg-card shadow-xs"
          >
            <button
              type="button"
              className="flex min-h-16 min-w-0 items-center gap-3 px-3 py-2 text-left outline-none hover:bg-muted/70 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-4"
              aria-expanded={edit}
              aria-controls={`${uid}-${q.id}`}
              onClick={() => setActiveQuestion(edit ? null : q.id)}
            >
              <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary/10 text-sm font-semibold tabular-nums text-primary">
                {index + 1}
              </span>
              <span className="grid min-w-0 flex-1 gap-0.5">
                <span className="truncate text-sm font-semibold">
                  {q.prompt.trim() || t.untitledQuestion}
                </span>
                <span className="min-w-0 truncate text-xs text-muted-foreground">
                  {[
                    t.kinds[q.kind],
                    group?.title,
                    incomplete ? t.needsReview : q.key ? t.automatic : t.manual,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </span>
              <span className="shrink-0 rounded-md bg-muted px-1.5 py-1 text-xs font-medium tabular-nums">
                {q.points / 100} {t.points.toLowerCase()}
              </span>
              <ChevronDown
                aria-hidden
                className={`size-4 shrink-0 ${edit ? "rotate-180" : ""}`}
              />
            </button>
            <div hidden={!edit} id={`${uid}-${q.id}`}>
              {edit && (
                <div className="grid gap-3 border-t p-3 sm:p-4">
                  <QuestionEditor
                    q={q}
                    quiz={quiz}
                    files={files}
                    onChange={(question) =>
                      onChange({
                        ...quiz,
                        questions: quiz.questions.map((item) =>
                          item.id === q.id ? question : item,
                        ),
                      })
                    }
                  />
                  <div className="border-t pt-2">
                    <OrderActions
                      name={name}
                      index={index}
                      length={quiz.questions.length}
                      onMove={(offset) =>
                        onChange({
                          ...quiz,
                          questions: move(quiz.questions, index, offset),
                        })
                      }
                      onCopy={() => {
                        if (quiz.questions.length >= 100) return;
                        const id = crypto.randomUUID();
                        const next = [...quiz.questions];
                        next.splice(index + 1, 0, { ...q, id });
                        onChange({ ...quiz, questions: next });
                        setActiveQuestion(id);
                      }}
                      onRemove={() =>
                        onChange({
                          ...quiz,
                          questions: quiz.questions.filter(
                            (item) => item.id !== q.id,
                          ),
                        })
                      }
                    />
                  </div>
                </div>
              )}
            </div>
          </section>
        );
      })}
      <Button
        type="button"
        variant="outline"
        className="min-h-11 w-fit"
        disabled={quiz.groups.length >= 40}
        onClick={() => {
          const id = crypto.randomUUID();
          onChange({
            ...quiz,
            groups: [...quiz.groups, { id, title: "", passage: "", media: [] }],
          });
          setActiveGroup(id);
        }}
      >
        <ListPlus aria-hidden />
        {t.addGroup}
      </Button>
      {workbook && (
        <WorkbookDialog
          endpoint={endpoint}
          onClose={() => setWorkbook(false)}
          onInspect={onInspect}
          onImport={(preview) => onImport(preview)}
        />
      )}
    </section>
  );
}
