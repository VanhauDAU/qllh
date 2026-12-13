"use client";

import { quizTotal } from "@qllh/domain";
import {
  AssessmentSettings,
  RevealSettings,
} from "../../quiz/assessment-settings";
import { useQuizLabels } from "../../quiz/labels";
import { useId, useState } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { ChevronDown, Lock } from "lucide-react";
import {
  assignmentKinds,
  gradeModes,
  hasTwoDecimals,
  submissionForms,
} from "@qllh/domain";
import { Input } from "@qllh/ui/components/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@qllh/ui/components/native-select";
import { cn } from "@qllh/ui/lib/utils";
import { formatDate } from "@/lib/format";
import { assignmentHref } from "../../shared/links";
import { DueField } from "../due-field";
import { card } from "../labels";
import type { AssignmentEditorView } from "../types";
import type { DraftValue } from "./draft-value";
import { MemberChecklist } from "./member-checklist";

type Change = (patch: Partial<DraftValue>) => void;

function Panel({
  sectionId,
  title,
  children,
  summary,
}: {
  sectionId?: string;
  title: string;
  summary?: string;
  children: React.ReactNode;
}) {
  const id = useId();
  if (summary !== undefined)
    return (
      <details id={sectionId} className={cn(card, "group/settings min-w-0")}>
        <summary className="flex min-h-14 cursor-pointer list-none items-center gap-2 rounded-xl px-4 py-2 outline-none hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
          <span className="grid min-w-0 flex-1 gap-0.5">
            <span className="text-sm font-semibold">{title}</span>
            {summary && (
              <span className="truncate text-xs text-muted-foreground">
                {summary}
              </span>
            )}
          </span>
          <ChevronDown
            aria-hidden
            className="size-4 shrink-0 text-muted-foreground group-open/settings:rotate-180"
          />
        </summary>
        <div className="grid gap-3 border-t p-4">{children}</div>
      </details>
    );
  return (
    <section
      id={sectionId}
      aria-labelledby={id}
      className={cn(card, "grid grid-cols-1 gap-3 p-4")}
    >
      <h2 id={id} className="text-base font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}

/** Nhóm lựa chọn dạng nút liền nhau; dùng radio thật để có bàn phím. */
export function ChoiceGroup<T extends string>({
  label,
  value,
  options,
  disabled,
  onChange,
}: {
  label: string;
  value: T;
  options: ReadonlyArray<{ id: T; label: string }>;
  disabled?: boolean;
  onChange: (value: T) => void;
}) {
  const name = useId();
  return (
    <fieldset disabled={disabled} className="min-w-0">
      <legend className="sr-only">{label}</legend>
      <div className="flex flex-wrap gap-1 rounded-lg bg-muted p-1">
        {options.map((option) => (
          <label
            key={option.id}
            className="flex min-h-9 flex-1 cursor-pointer items-center justify-center rounded-md px-2 text-center text-sm whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground has-checked:bg-background has-checked:font-medium has-checked:text-foreground has-checked:shadow-xs has-focus-visible:ring-3 has-focus-visible:ring-ring/50 has-disabled:cursor-default"
          >
            <input
              type="radio"
              name={name}
              className="sr-only"
              checked={value === option.id}
              onChange={() => onChange(option.id)}
            />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function CheckRow({
  label,
  hint,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm has-disabled:cursor-default has-disabled:opacity-60">
      <input
        type="checkbox"
        className="size-4 shrink-0 accent-primary"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span className="min-w-0">
        {label}
        {hint ? (
          <span className="block text-xs text-muted-foreground">{hint}</span>
        ) : null}
      </span>
    </label>
  );
}

/** Cách chấm và thang điểm: thuộc phần đề, khóa khi đã có bài được chấm. */
function GradingPanel({
  editor,
  value,
  onChange,
}: {
  editor: AssignmentEditorView;
  value: DraftValue;
  onChange: Change;
}) {
  const t = useTranslations();
  const id = useId();
  const quizLabels = useQuizLabels();
  // Chỉ ghi vào bản nháp khi là số hợp lệ; gõ dở dang không làm hỏng tự lưu.
  const [text, setText] = useState<string | null>(null);
  const valid = (raw: string) => {
    const score = Number(raw.replace(",", "."));
    return raw.trim() &&
      score > 0 &&
      score <= editor.limits.maxScore &&
      hasTwoDecimals(score)
      ? score
      : null;
  };
  const invalid = text !== null && valid(text) === null;
  if (value.quiz) {
    const quiz = value.quiz;
    return (
      <Panel title={t("m05AssignmentsGrading")}>
        <div className="grid gap-1 rounded-lg bg-primary/8 p-3">
          <span className="text-xs font-medium text-primary">
            {quizLabels.total}
          </span>
          <strong className="text-2xl font-semibold tabular-nums">
            {quizTotal(quiz) / 100}
          </strong>
          <p className="text-xs text-muted-foreground">
            {quizLabels.scoreFromQuestions}
          </p>
        </div>
        <label className="grid gap-1.5 text-sm font-medium">
          {quizLabels.returnMode}
          <select
            className="min-h-11 min-w-0 rounded-md border bg-background px-2 text-sm"
            value={quiz.returnMode}
            onChange={(event) =>
              onChange({
                quiz: {
                  ...quiz,
                  returnMode:
                    event.target.value === "AUTO" ? "AUTO" : "TEACHER",
                },
              })
            }
          >
            <option value="TEACHER">{quizLabels.teacher}</option>
            <option value="AUTO">{quizLabels.auto}</option>
          </select>
        </label>
        <RevealSettings quiz={quiz} onChange={(quiz) => onChange({ quiz })} />
        <AssessmentSettings
          quiz={quiz}
          locked={editor.revising && editor.submittedCount > 0}
          onChange={(quiz) => onChange({ quiz })}
        />
        {quiz.returnMode === "AUTO" && (
          <p className="text-xs text-muted-foreground">{quizLabels.autoHint}</p>
        )}
        {editor.gradeLocked && (
          <p className="text-xs text-muted-foreground">
            {t("m05AssignmentsGradeLocked")}
          </p>
        )}
      </Panel>
    );
  }
  return (
    <Panel title={t("m05AssignmentsGrading")}>
      <ChoiceGroup
        label={t("m05AssignmentsGrading")}
        value={value.gradeMode}
        disabled={editor.gradeLocked}
        options={gradeModes.map((mode) => ({
          id: mode,
          label: t(`m05GradeMode_${mode}`),
        }))}
        onChange={(gradeMode) => {
          setText(null);
          onChange({
            gradeMode,
            maxScore:
              gradeMode === "NUMERIC"
                ? (value.maxScore ?? Math.min(10, editor.limits.maxScore))
                : null,
          });
        }}
      />
      {value.gradeMode === "NUMERIC" ? (
        <div className="grid gap-1.5">
          <label htmlFor={id} className="text-sm font-medium">
            {t("m05AssignmentsMaxScore")}
          </label>
          <Input
            id={id}
            inputMode="decimal"
            className="min-h-11 w-28 tabular-nums"
            disabled={editor.gradeLocked}
            aria-invalid={invalid || undefined}
            aria-describedby={invalid ? `${id}-error` : undefined}
            value={text ?? String(value.maxScore ?? "")}
            onChange={(event) => {
              setText(event.target.value);
              const score = valid(event.target.value);
              if (score !== null) onChange({ maxScore: score });
            }}
            onBlur={() => setText(null)}
          />
          {invalid ? (
            <p id={`${id}-error`} className="text-xs text-destructive">
              {t("m05AssignmentsMaxScoreInvalid", {
                max: editor.limits.maxScore,
              })}
            </p>
          ) : null}
        </div>
      ) : null}
      {editor.gradeLocked ? (
        <p className="flex items-start gap-2 text-xs text-muted-foreground">
          <Lock aria-hidden className="mt-0.5 size-3.5 shrink-0" />
          {t("m05AssignmentsGradeLocked")}
        </p>
      ) : null}
    </Panel>
  );
}

export function SettingsPanel({
  editor,
  focusPrefix,
  value,
  onChange,
}: {
  editor: AssignmentEditorView;
  focusPrefix?: string;
  value: DraftValue;
  onChange: Change;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const quizLabels = useQuizLabels();
  const ids = useId();
  if (editor.revising)
    return (
      <div className="grid min-w-0 grid-cols-1 content-start gap-4">
        <GradingPanel editor={editor} value={value} onChange={onChange} />
        <p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">
          {t("m05AssignmentsRevisingSettings")}{" "}
          <Link
            href={assignmentHref(editor.id, "cai-dat")}
            className="font-medium text-foreground underline underline-offset-2"
          >
            {t("m05AssignmentsOpenSettings")}
          </Link>
        </p>
      </div>
    );
  const active = editor.members.filter((member) => member.status === "ACTIVE");
  return (
    <div className="grid min-w-0 grid-cols-1 content-start gap-4">
      <Panel
        sectionId={focusPrefix && `${focusPrefix}-audience`}
        title={t("m05AssignmentsAudience")}
      >
        <ChoiceGroup
          label={t("m05AssignmentsAudience")}
          value={value.scope}
          options={[
            { id: "CLASS", label: t("m05AssignmentsWholeClass") },
            { id: "INDIVIDUAL", label: t("m05AssignmentsSomeStudents") },
          ]}
          onChange={(scope) => onChange({ scope })}
        />
        {value.scope === "CLASS" ? (
          <p className="text-xs text-muted-foreground">
            {t("m05AssignmentsWholeClassHint", { count: active.length })}
          </p>
        ) : (
          <MemberChecklist
            label={t("m05AssignmentsSomeStudents")}
            members={editor.members}
            selected={value.membershipIds}
            onChange={(membershipIds) => onChange({ membershipIds })}
          />
        )}
      </Panel>
      <Panel
        sectionId={focusPrefix && `${focusPrefix}-due`}
        title={t("m05AssignmentsDue")}
      >
        <DueField
          label={t("m05AssignmentsDue")}
          hideLabel
          value={value.dueAt}
          timeZone={editor.class.timezone}
          clearLabel={t("m05AssignmentsDueNoneShort")}
          onChange={(dueAt) => onChange({ dueAt })}
        />
        {value.dueAt ? (
          <CheckRow
            label={t("m05AssignmentsAllowLate")}
            hint={t("m05AssignmentsAllowLateHint")}
            checked={value.allowLate}
            onChange={(allowLate) => onChange({ allowLate })}
          />
        ) : null}
      </Panel>
      {value.quiz && (
        <GradingPanel editor={editor} value={value} onChange={onChange} />
      )}
      <Panel
        title={value.quiz ? quizLabels.supplemental : t("m05AssignmentsForms")}
        summary={
          value.quiz
            ? value.allowedForms.map((form) => t(`m05Form_${form}`)).join(", ")
            : undefined
        }
      >
        {value.quiz && (
          <p className="text-xs text-muted-foreground">
            {quizLabels.supplementalHint}
          </p>
        )}
        <div className="-my-1">
          {submissionForms.map((form) => (
            <CheckRow
              key={form}
              label={t(`m05Form_${form}`)}
              checked={value.allowedForms.includes(form)}
              onChange={(checked) =>
                onChange({
                  allowedForms: submissionForms.filter((item) =>
                    item === form ? checked : value.allowedForms.includes(item),
                  ),
                })
              }
            />
          ))}
        </div>
      </Panel>
      {!value.quiz && (
        <GradingPanel editor={editor} value={value} onChange={onChange} />
      )}
      <Panel
        title={t("m05AssignmentsMore")}
        summary={
          value.quiz
            ? [
                t(`m05Kind_${value.kind}`),
                value.lessonId
                  ? editor.lessons.find(({ id }) => id === value.lessonId)
                      ?.title
                  : undefined,
              ]
                .filter(Boolean)
                .join(" · ")
            : undefined
        }
      >
        <div className="grid gap-1.5">
          <label htmlFor={`${ids}-kind`} className="text-sm font-medium">
            {t("m05AssignmentsKind")}
          </label>
          <NativeSelect
            id={`${ids}-kind`}
            className="w-full"
            value={value.kind}
            onChange={(event) =>
              onChange({ kind: event.target.value as DraftValue["kind"] })
            }
          >
            {assignmentKinds.map((kind) => (
              <NativeSelectOption key={kind} value={kind}>
                {t(`m05Kind_${kind}`)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        <div
          id={focusPrefix && `${focusPrefix}-lesson`}
          className="grid gap-1.5"
        >
          <label htmlFor={`${ids}-lesson`} className="text-sm font-medium">
            {t("m05AssignmentsLesson")}
          </label>
          <NativeSelect
            id={`${ids}-lesson`}
            className="w-full"
            value={value.lessonId ?? ""}
            onChange={(event) =>
              onChange({ lessonId: event.target.value || null })
            }
          >
            <NativeSelectOption value="">
              {t("m05AssignmentsNoLesson")}
            </NativeSelectOption>
            {editor.lessons.map((lesson) => (
              <NativeSelectOption key={lesson.id} value={lesson.id}>
                {[
                  lesson.code,
                  formatDate(lesson.startsAt, locale, editor.class.timezone),
                  lesson.title,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        <CheckRow
          label={t("m05AssignmentsNotify")}
          checked={value.notifyOnPublish}
          onChange={(notifyOnPublish) => onChange({ notifyOnPublish })}
        />
      </Panel>
    </div>
  );
}
