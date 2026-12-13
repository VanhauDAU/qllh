"use client";

import { useId, useState } from "react";
import { useLocale } from "next-intl";
import {
  AudioLines,
  ArrowDown,
  ArrowUp,
  Copy,
  CheckSquare,
  ChevronDown,
  CircleCheck,
  CircleDot,
  FileSpreadsheet,
  ListPlus,
  MoreHorizontal,
  NotebookPen,
  PenLine,
  Table2,
  TextCursorInput,
  Type,
  Trash2,
} from "lucide-react";
import { quizTotal, type Quiz, type QuizQuestion } from "@qllh/domain";
import { Button } from "@qllh/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@qllh/ui/components/dropdown-menu";
import { Input } from "@qllh/ui/components/input";
import { Textarea } from "@qllh/ui/components/textarea";
import type { AssignmentFileView } from "../assignments/types";
import { useQuizLabels } from "./labels";
import { quizIssueText, type QuizIssue } from "./quiz-issues";
import { MediaEditor } from "./media-editor";
import { createQuestion, QuestionEditor } from "./question-editor";
import { WorkbookDialog, type WorkbookPreview } from "./workbook-dialog";
export type { WorkbookPreview } from "./workbook-dialog";

const label = "grid min-w-0 gap-1 text-sm";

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
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-10 shrink-0"
            aria-label={`${t.questionActions} · ${name}`}
          />
        }
      >
        <MoreHorizontal aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuItem
          className="min-h-9"
          disabled={index === 0}
          onClick={() => onMove(-1)}
        >
          <ArrowUp aria-hidden />
          {t.up}
        </DropdownMenuItem>
        <DropdownMenuItem
          className="min-h-9"
          disabled={index + 1 === length}
          onClick={() => onMove(1)}
        >
          <ArrowDown aria-hidden />
          {t.down}
        </DropdownMenuItem>
        <DropdownMenuItem className="min-h-9" onClick={onCopy}>
          <Copy aria-hidden />
          {t.duplicate}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          className="min-h-9"
          variant="destructive"
          onClick={onRemove}
        >
          <Trash2 aria-hidden />
          {t.remove}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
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
  attachmentAnchor,
  issues,
  endpoint,
  onChange,
  onInspect,
  onImport,
}: {
  quiz: Quiz;
  files: AssignmentFileView[];
  attachmentAnchor: string;
  issues: QuizIssue[];
  endpoint: string;
  onChange: (quiz: Quiz) => void;
  onInspect: (file: File) => Promise<WorkbookPreview | null>;
  onImport: (preview: WorkbookPreview) => Promise<boolean>;
}) {
  const t = useQuizLabels();
  const locale = useLocale();
  const uid = useId();
  const [activeQuestion, setActiveQuestion] = useState<string | null>(null);
  const [activeGroup, setActiveGroup] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const [workbook, setWorkbook] = useState(false);
  const [creating, setCreating] = useState(false);
  const showTypes = !quiz.questions.length || creating;
  const itemIssues = new Map<string, QuizIssue[]>();
  for (const issue of issues)
    if (issue.target) {
      const list = itemIssues.get(issue.target.id) ?? [];
      list.push(issue);
      itemIssues.set(issue.target.id, list);
    }
  const pending = itemIssues.size;

  function addQuestion(kind: QuizQuestion["kind"]) {
    const q = createQuestion(kind, `${t.slots} 1`);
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
              id={`quiz-edit-${group.id}`}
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
                  <ItemIssues
                    items={itemIssues.get(group.id)}
                    locale={locale}
                    blank={t.slots}
                  />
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
                    attachmentAnchor={attachmentAnchor}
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
        const problems = itemIssues.get(q.id);
        return (
          <section
            key={q.id}
            className="grid min-w-0 overflow-hidden rounded-xl border bg-card shadow-xs"
          >
            <div className="flex min-w-0 items-center pr-2">
              <button
                id={`quiz-edit-${q.id}`}
                type="button"
                className="flex min-h-16 min-w-0 flex-1 items-center gap-3 px-3 py-2 text-left outline-none hover:bg-muted/70 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-4"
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
                      problems?.length
                        ? quizIssueText(problems[0]!, locale, t.slots)
                        : q.key
                          ? t.automatic
                          : t.manual,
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
            <div hidden={!edit} id={`${uid}-${q.id}`}>
              {edit && (
                <div className="grid gap-3 border-t p-3 sm:p-4">
                  <ItemIssues
                    items={problems}
                    locale={locale}
                    blank={t.slots}
                  />
                  <QuestionEditor
                    q={q}
                    groups={quiz.groups}
                    files={files}
                    attachmentAnchor={attachmentAnchor}
                    onChange={(question) =>
                      onChange({
                        ...quiz,
                        questions: quiz.questions.map((item) =>
                          item.id === q.id ? question : item,
                        ),
                      })
                    }
                  />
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

function ItemIssues({
  items,
  locale,
  blank,
}: {
  items?: QuizIssue[];
  locale: string;
  blank: string;
}) {
  if (!items?.length) return null;
  return (
    <ul className="list-disc space-y-0.5 rounded-md border border-destructive/25 bg-destructive/5 py-2 pr-2 pl-6 text-sm text-destructive">
      {items.map((item, index) => (
        <li key={index}>{quizIssueText(item, locale, blank)}</li>
      ))}
    </ul>
  );
}
