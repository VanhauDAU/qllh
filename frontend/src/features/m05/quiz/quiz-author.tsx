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
  Plus,
  PenLine,
  Table2,
  TextCursorInput,
  Type,
  Trash2,
} from "lucide-react";
import {
  quizQuestionOrder,
  quizSections,
  quizTotal,
  type Quiz,
  type QuizQuestion,
} from "@qllh/domain";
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
import { cn } from "@qllh/ui/lib/utils";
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

/** Tóm tắt một dòng: ô trống `{{n}}` hiện thành gạch dưới. */
const summary = (text: string) =>
  text
    .replace(/\{\{\d+\}\}/g, "____")
    .replace(/\s+/g, " ")
    .trim();

function OrderActions({
  name,
  canUp,
  canDown,
  onMove,
  onCopy,
  onRemove,
}: {
  name: string;
  canUp: boolean;
  canDown: boolean;
  onMove: (offset: number) => void;
  onCopy?: () => void;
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
          disabled={!canUp}
          onClick={() => onMove(-1)}
        >
          <ArrowUp aria-hidden />
          {t.up}
        </DropdownMenuItem>
        <DropdownMenuItem
          className="min-h-9"
          disabled={!canDown}
          onClick={() => onMove(1)}
        >
          <ArrowDown aria-hidden />
          {t.down}
        </DropdownMenuItem>
        {onCopy && (
          <DropdownMenuItem className="min-h-9" onClick={onCopy}>
            <Copy aria-hidden />
            {t.duplicate}
          </DropdownMenuItem>
        )}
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

type Group = Quiz["groups"][number];
type Block = { group: Group | null; questions: QuizQuestion[] };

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
  const [active, setActive] = useState<string | null>(null);
  /** Nơi đang mở bảng chọn dạng câu: "root" (cuối danh sách) hoặc id nhóm. */
  const [adding, setAdding] = useState<string | null>(null);
  /** Câu/nhóm vừa tạo: chưa nhắc lỗi cho đến khi giáo viên thu gọn lần đầu. */
  const [fresh, setFresh] = useState<ReadonlySet<string>>(new Set());
  const [workbook, setWorkbook] = useState(false);
  const full = quiz.questions.length >= 100;
  const itemIssues = new Map<string, QuizIssue[]>();
  for (const issue of issues)
    if (issue.target && !fresh.has(issue.target.id)) {
      const list = itemIssues.get(issue.target.id) ?? [];
      list.push(issue);
      itemIssues.set(issue.target.id, list);
    }
  const pending = itemIssues.size;

  const blocks: Block[] = [
    ...quizSections(quiz),
    ...quiz.groups
      .filter((g) => !quiz.questions.some((q) => q.groupId === g.id))
      .map((group) => ({ group, questions: [] })),
  ];
  const numberOf = new Map(
    blocks.flatMap((b) => b.questions).map((q, i) => [q.id, i + 1]),
  );
  /** Lưu theo đúng thứ tự hiển thị để học viên và giáo viên thấy như nhau. */
  const commit = (next: Quiz) =>
    onChange({ ...next, questions: quizQuestionOrder(next) });
  const fromBlocks = (next: Block[]) =>
    commit({ ...quiz, questions: next.flatMap((b) => b.questions) });

  function toggle(id: string) {
    if (active === id) {
      setActive(null);
      if (fresh.has(id))
        setFresh((set) => new Set([...set].filter((item) => item !== id)));
    } else setActive(id);
  }

  function addQuestion(kind: QuizQuestion["kind"], groupId: string | null) {
    const q = { ...createQuestion(kind), groupId };
    const questions = [...quiz.questions];
    let last = -1;
    if (groupId !== null)
      questions.forEach((item, i) => {
        if (item.groupId === groupId) last = i;
      });
    questions.splice(last < 0 ? questions.length : last + 1, 0, q);
    commit({ ...quiz, questions });
    setFresh((set) => new Set(set).add(q.id));
    setActive(q.id);
    setAdding(null);
    requestAnimationFrame(() =>
      document
        .getElementById(`${uid}-${q.id}`)
        ?.querySelector("textarea")
        ?.focus(),
    );
  }

  function questionCard(
    q: QuizQuestion,
    moves: { canUp: boolean; canDown: boolean; onMove: (o: number) => void },
  ) {
    const edit = active === q.id;
    const number = numberOf.get(q.id) ?? 0;
    const problems = itemIssues.get(q.id);
    return (
      <section
        key={q.id}
        className={cn(
          "grid min-w-0 overflow-hidden rounded-xl border bg-card shadow-xs",
          edit && "border-primary/40 ring-1 ring-primary/15",
        )}
      >
        <div className="flex min-w-0 items-center pr-1.5">
          <button
            id={`quiz-edit-${q.id}`}
            type="button"
            className="flex min-h-14 min-w-0 flex-1 items-center gap-3 px-3 py-2 text-left outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            aria-expanded={edit}
            aria-controls={`${uid}-${q.id}`}
            onClick={() => toggle(q.id)}
          >
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary/10 text-sm font-semibold tabular-nums text-primary">
              {number}
            </span>
            <span className="grid min-w-0 flex-1 gap-0.5">
              <span
                className={cn(
                  "truncate text-sm font-medium",
                  !q.prompt.trim() && "text-muted-foreground italic",
                )}
              >
                {summary(q.prompt) || t.untitledQuestion}
              </span>
              <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                <span className="min-w-0 truncate">
                  <span className="tabular-nums sm:hidden">
                    {q.points / 100} {t.points.toLowerCase()} ·{" "}
                  </span>
                  {t.kinds[q.kind]} · {q.key ? t.automatic : t.manual}
                </span>
                {problems?.length ? (
                  <span className="shrink-0 rounded-full bg-amber-100 px-1.5 py-px font-medium text-amber-900 dark:bg-amber-400/15 dark:text-amber-100">
                    {t.needsReview}
                  </span>
                ) : null}
              </span>
            </span>
            <span className="hidden shrink-0 text-xs font-medium tabular-nums text-muted-foreground sm:inline">
              {q.points / 100} {t.points.toLowerCase()}
            </span>
            <ChevronDown
              aria-hidden
              className={cn(
                "hidden size-4 shrink-0 text-muted-foreground transition-transform sm:block",
                edit && "rotate-180",
              )}
            />
          </button>
          <OrderActions
            name={`${t.questionNumber} ${number}`}
            {...moves}
            onCopy={
              full
                ? undefined
                : () => {
                    const id = crypto.randomUUID();
                    const questions = [...quiz.questions];
                    questions.splice(
                      questions.findIndex((item) => item.id === q.id) + 1,
                      0,
                      { ...q, id },
                    );
                    commit({ ...quiz, questions });
                    setActive(id);
                  }
            }
            onRemove={() =>
              commit({
                ...quiz,
                questions: quiz.questions.filter((item) => item.id !== q.id),
              })
            }
          />
        </div>
        <div hidden={!edit} id={`${uid}-${q.id}`}>
          {edit && (
            <div className="grid gap-3 border-t p-3 sm:p-4">
              <ItemIssues items={problems} locale={locale} blank={t.slots} />
              <QuestionEditor
                q={q}
                groups={quiz.groups}
                files={files}
                attachmentAnchor={attachmentAnchor}
                onChange={(question) =>
                  commit({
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
  }

  function groupBlock(group: Group, questions: QuizQuestion[], index: number) {
    const edit = active === group.id;
    const problems = itemIssues.get(group.id);
    const first = questions[0] && numberOf.get(questions[0].id);
    const last = questions.at(-1) && numberOf.get(questions.at(-1)!.id);
    const change = (patch: Partial<Group>) =>
      commit({
        ...quiz,
        groups: quiz.groups.map((item) =>
          item.id === group.id ? { ...item, ...patch } : item,
        ),
      });
    const range = first
      ? `${t.questionNumber} ${first === last ? first : `${first}–${last}`}`
      : null;
    return (
      <section
        key={group.id}
        className="grid min-w-0 gap-2 rounded-2xl border border-primary/20 bg-primary/[0.03] p-2"
      >
        <div
          className={cn(
            "flex min-w-0 items-center rounded-xl bg-card pr-1.5 shadow-xs",
            edit && "ring-1 ring-primary/30",
          )}
        >
          <button
            id={`quiz-edit-${group.id}`}
            type="button"
            className="flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-xl px-3 py-2 text-left outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            aria-expanded={edit}
            aria-controls={`${uid}-${group.id}`}
            onClick={() => toggle(group.id)}
          >
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
              <AudioLines className="size-4" aria-hidden />
            </span>
            <span className="grid min-w-0 flex-1 gap-0.5">
              <span
                className={cn(
                  "truncate text-sm font-semibold",
                  !group.title.trim() && "text-muted-foreground italic",
                )}
              >
                {group.title.trim() || t.noPassage}
              </span>
              <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                <span className="shrink-0">{range ?? t.groupEmpty}</span>
                {group.passage.trim() && (
                  <span className="min-w-0 flex-1 truncate">
                    · {summary(group.passage)}
                  </span>
                )}
                {problems?.length ? (
                  <span className="shrink-0 rounded-full bg-amber-100 px-1.5 py-px font-medium text-amber-900 dark:bg-amber-400/15 dark:text-amber-100">
                    {t.needsReview}
                  </span>
                ) : null}
              </span>
            </span>
            <ChevronDown
              aria-hidden
              className={cn(
                "hidden size-4 shrink-0 text-muted-foreground transition-transform sm:block",
                edit && "rotate-180",
              )}
            />
          </button>
          <OrderActions
            name={group.title || t.group}
            canUp={questions.length > 0 && index > 0}
            canDown={
              questions.length > 0 &&
              index + 1 < blocks.length &&
              blocks[index + 1]!.questions.length > 0
            }
            onMove={(offset) => fromBlocks(move(blocks, index, offset))}
            onCopy={
              quiz.groups.length >= 40 ||
              quiz.questions.length + questions.length > 100
                ? undefined
                : () => {
                    const id = crypto.randomUUID();
                    const copy: Block = {
                      group: { ...group, id },
                      questions: questions.map((q) => ({
                        ...q,
                        id: crypto.randomUUID(),
                        groupId: id,
                      })),
                    };
                    const next = [...blocks];
                    next.splice(index + 1, 0, copy);
                    commit({
                      ...quiz,
                      groups: [...quiz.groups, copy.group!],
                      questions: next.flatMap((b) => b.questions),
                    });
                    setActive(id);
                  }
            }
            onRemove={() =>
              commit({
                ...quiz,
                groups: quiz.groups.filter((item) => item.id !== group.id),
                questions: quiz.questions.map((q) =>
                  q.groupId === group.id ? { ...q, groupId: null } : q,
                ),
              })
            }
          />
        </div>
        <div id={`${uid}-${group.id}`} hidden={!edit}>
          {edit && (
            <div className="grid gap-3 rounded-xl border bg-card p-3 sm:p-4">
              <h3 className="text-sm font-semibold">{t.groupSettings}</h3>
              <ItemIssues items={problems} locale={locale} blank={t.slots} />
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
                  rows={4}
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
        {questions.length > 0 && (
          <div className="grid gap-2 sm:pl-4">
            {questions.map((q, i) =>
              questionCard(q, {
                canUp: i > 0,
                canDown: i + 1 < questions.length,
                onMove: (offset) => {
                  const next = [...blocks];
                  next[index] = {
                    group,
                    questions: move(questions, i, offset),
                  };
                  fromBlocks(next);
                },
              }),
            )}
          </div>
        )}
        {adding === group.id ? (
          <TypePicker
            onPick={(kind) => addQuestion(kind, group.id)}
            onCancel={() => setAdding(null)}
            disabled={full}
          />
        ) : (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="min-h-10 justify-self-start sm:ml-4"
            disabled={full}
            onClick={() => setAdding(group.id)}
          >
            <Plus aria-hidden />
            {t.addToGroup}
          </Button>
        )}
      </section>
    );
  }

  return (
    <section className="grid min-w-0 gap-3" aria-labelledby={`${uid}-title`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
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
            {pending > 0 && (
              <span className="text-amber-700 dark:text-amber-300">
                {` · ${t.needsReview} ${pending}`}
              </span>
            )}
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          onClick={() => setWorkbook(true)}
        >
          <FileSpreadsheet aria-hidden />
          {t.import}
        </Button>
      </div>
      {blocks.map((block, index) =>
        block.group
          ? groupBlock(block.group, block.questions, index)
          : questionCard(block.questions[0]!, {
              canUp: index > 0,
              canDown:
                index + 1 < blocks.length &&
                blocks[index + 1]!.questions.length > 0,
              onMove: (offset) => fromBlocks(move(blocks, index, offset)),
            }),
      )}
      {!quiz.questions.length || adding === "root" ? (
        <TypePicker
          title={quiz.questions.length ? undefined : t.pickType}
          disabled={full}
          onPick={(kind) => addQuestion(kind, null)}
          onCancel={quiz.questions.length ? () => setAdding(null) : undefined}
        />
      ) : null}
      <div className="flex flex-wrap gap-2">
        {quiz.questions.length > 0 && adding !== "root" && (
          <Button
            type="button"
            className="min-h-11"
            disabled={full}
            onClick={() => setAdding("root")}
          >
            <ListPlus aria-hidden />
            {t.addQuestion}
          </Button>
        )}
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          disabled={quiz.groups.length >= 40}
          onClick={() => {
            const id = crypto.randomUUID();
            onChange({
              ...quiz,
              groups: [
                ...quiz.groups,
                { id, title: "", passage: "", media: [] },
              ],
            });
            setFresh((set) => new Set(set).add(id));
            setActive(id);
          }}
        >
          <AudioLines aria-hidden />
          {t.addGroup}
        </Button>
      </div>
      {workbook && (
        <WorkbookDialog
          endpoint={endpoint}
          existing={quiz}
          onClose={() => setWorkbook(false)}
          onInspect={onInspect}
          onImport={(preview) => onImport(preview)}
        />
      )}
    </section>
  );
}

function TypePicker({
  title,
  disabled,
  onPick,
  onCancel,
}: {
  title?: string;
  disabled: boolean;
  onPick: (kind: QuizQuestion["kind"]) => void;
  onCancel?: () => void;
}) {
  const t = useQuizLabels();
  const [more, setMore] = useState(false);
  return (
    <div className="grid gap-3 rounded-xl border bg-muted/35 p-3 sm:p-4">
      {title && <h3 className="text-sm font-semibold">{title}</h3>}
      <div className="grid grid-cols-2 gap-2 xl:grid-cols-3">
        {questionTypes
          .slice(0, more ? questionTypes.length : 6)
          .map((choice) => {
            const Icon = choice.icon;
            return (
              <button
                type="button"
                key={choice.kind}
                disabled={disabled}
                onClick={() => onPick(choice.kind)}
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
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="min-h-10"
          aria-expanded={more}
          onClick={() => setMore(!more)}
        >
          <ChevronDown aria-hidden className={more ? "rotate-180" : ""} />
          {t.moreTypes}
        </Button>
        {onCancel && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="min-h-10"
            onClick={onCancel}
          >
            {t.cancel}
          </Button>
        )}
      </div>
    </div>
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
    <ul className="list-disc space-y-0.5 rounded-lg border border-amber-300 bg-amber-50 py-2 pr-3 pl-7 text-sm text-amber-950 dark:border-amber-500/40 dark:bg-amber-400/10 dark:text-amber-100">
      {items.map((item, index) => (
        <li key={index}>{quizIssueText(item, locale, blank)}</li>
      ))}
    </ul>
  );
}
