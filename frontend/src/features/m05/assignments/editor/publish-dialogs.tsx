"use client";

import { useId, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import type { AssignmentIssue } from "@qllh/domain/client";
import { Field, FieldDescription, FieldLabel } from "@qllh/ui/components/field";
import { Textarea } from "@qllh/ui/components/textarea";
import { ActionDialog } from "@/features/portals/shared/action-dialog";
import { formatDateTime } from "@/lib/format";
import { apiRequest, type ApiResult } from "@/lib/api-client";
import { DueField } from "../due-field";
import { useQuizLabels } from "../../quiz/labels";
import { useAssignmentText } from "../labels";
import { assignmentApi, type AssignmentEditorView } from "../types";
import type { DraftValue } from "./draft-value";

/** Máy chủ nêu lý do chưa công bố được: trả về để trình soạn chỉ ra chỗ thiếu. */
export function issuesOf(result: ApiResult): AssignmentIssue[] | null {
  return !result.ok &&
    result.code === "ASSIGNMENT_NOT_PUBLISHABLE" &&
    Array.isArray(result.details?.issues)
    ? (result.details.issues as AssignmentIssue[])
    : null;
}

type Common = {
  editor: AssignmentEditorView;
  value: DraftValue;
  expectedVersion: number;
  /** Bản nháp đang soạn (`AssignmentEditorView.draftToken`). */
  draftToken: string | undefined;
  onOpenChange: (open: boolean) => void;
  onIssues: (issues: AssignmentIssue[]) => void;
  onDone: () => void;
  onStale: () => void;
  finalFocus: () => HTMLElement | null;
};

/** Gửi lệnh; thiếu thông tin thì đóng hộp và chỉ chỗ thiếu trong trình soạn. */
async function run(
  { onIssues, onDone, onOpenChange, onStale }: Common,
  request: () => Promise<ApiResult>,
): Promise<ApiResult> {
  const result = await request();
  const issues = issuesOf(result);
  if (issues) {
    onOpenChange(false);
    onIssues(issues);
    return { ok: false, code: "HANDLED" };
  }
  if (result.ok) onDone();
  else if (
    result.code === "ASSIGNMENT_DRAFT_STALE" ||
    result.code === "ASSIGNMENT_ALREADY_PUBLISHED"
  )
    onStale();
  return result;
}

export function ScheduleSummary({
  editor,
  value,
  publishAt,
}: Pick<Common, "editor" | "value"> & { publishAt?: string | null }) {
  const t = useTranslations();
  const quizLabels = useQuizLabels();
  const text = useAssignmentText();
  const locale = useLocale();
  const active = editor.members.filter((member) => member.status === "ACTIVE");
  const students =
    value.scope === "CLASS"
      ? active.length
      : active.filter((member) =>
          value.membershipIds.includes(member.membershipId),
        ).length;
  const zone =
    publishAt &&
    new Intl.DateTimeFormat(locale, {
      timeZone: editor.class.timezone,
      timeZoneName: "shortOffset",
    })
      .formatToParts(new Date(publishAt))
      .find((part) => part.type === "timeZoneName")?.value;
  const rows = [
    ...(publishAt
      ? [
          [
            t("m05AssignmentsPublishAt"),
            `${formatDateTime(publishAt, locale, editor.class.timezone)}${zone ? ` · ${zone}` : ""}`,
          ],
        ]
      : []),
    [t("m05AssignmentsClass"), editor.class.name],
    [
      t("m05AssignmentsAudience"),
      value.scope === "CLASS"
        ? publishAt
          ? t("m05AssignmentsScheduleClassAudience")
          : t("m05AssignmentsWholeClassCount", { count: students })
        : t("m05AssignmentsStudentsCount", {
            count: publishAt ? value.membershipIds.length : students,
          }),
    ],
    [t("m05AssignmentsDue"), text.due(value.dueAt, editor.class.timezone)],
    [
      t("m05AssignmentsForms"),
      value.quiz && !value.allowedForms.length
        ? quizLabels.onScreen
        : text.forms(value.allowedForms),
    ],
    [t("m05AssignmentsGrading"), text.grade(value.gradeMode, value.maxScore)],
    [t("m05AssignmentsTitle"), value.title],
    [t("m05AssignmentsFiles"), String(value.attachments.length)],
  ];
  return (
    <dl className="grid gap-x-4 gap-y-2 rounded-lg bg-muted/50 p-3 text-sm sm:grid-cols-[8rem_minmax(0,1fr)]">
      {rows.map(([label, content]) => (
        <div key={label} className="sm:contents">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="font-medium break-words">{content}</dd>
        </div>
      ))}
    </dl>
  );
}

export function PublishDialog(props: Common) {
  const t = useTranslations();
  const {
    editor,
    value,
    expectedVersion,
    draftToken,
    onOpenChange,
    finalFocus,
  } = props;
  const release = editor.release;
  const [source, setSource] = useState<"DRAFT" | "SCHEDULED">(
    release ? "SCHEDULED" : "DRAFT",
  );
  const chosen =
    release && source === "SCHEDULED"
      ? {
          ...release.settings,
          ...release.content,
          attachments: release.attachments.map(({ versionId, caption }) => ({
            versionId,
            caption: caption ?? "",
          })),
        }
      : value;
  return (
    <ActionDialog
      open
      onOpenChange={onOpenChange}
      finalFocus={finalFocus}
      compactScroll
      title={t("m05AssignmentsPublishTitle")}
      description={
        chosen.notifyOnPublish
          ? t("m05AssignmentsPublishHint")
          : t("m05AssignmentsPublishQuietHint")
      }
      submitLabel={t("m05AssignmentsPublish")}
      successText={t("m05AssignmentsPublished")}
      reason={false}
      onSubmit={() =>
        run(props, () =>
          apiRequest(assignmentApi(editor.id, "/publish"), {
            body: {
              expectedVersion,
              draftToken,
              source,
              releaseId: release?.id ?? null,
            },
          }),
        )
      }
    >
      {release ? (
        <fieldset className="grid gap-2">
          <legend className="mb-2 font-medium">
            {t("m05AssignmentsPublishChoose")}
          </legend>
          <label className="flex min-h-11 items-center gap-2 rounded-md border px-3 py-2 text-sm">
            <input
              type="radio"
              name="publish-source"
              checked={source === "SCHEDULED"}
              onChange={() => setSource("SCHEDULED")}
            />
            {t("m05AssignmentsPublishScheduled")}
          </label>
          <label className="flex min-h-11 items-center gap-2 rounded-md border px-3 py-2 text-sm">
            <input
              type="radio"
              name="publish-source"
              checked={source === "DRAFT"}
              onChange={() => setSource("DRAFT")}
            />
            {t("m05AssignmentsPublishDraft")}
          </label>
        </fieldset>
      ) : null}
      <ScheduleSummary editor={editor} value={chosen} />
    </ActionDialog>
  );
}

export function ScheduleDialog(props: Common) {
  const t = useTranslations();
  const {
    editor,
    value,
    expectedVersion,
    draftToken,
    onOpenChange,
    finalFocus,
  } = props;
  const [publishAt, setPublishAt] = useState<string | null>(
    editor.scheduledPublishAt,
  );
  const label = editor.release
    ? t("m05AssignmentsReschedule")
    : t("m05AssignmentsSchedule");
  return (
    <ActionDialog
      open
      onOpenChange={onOpenChange}
      finalFocus={finalFocus}
      compactScroll
      title={label}
      description={t("m05AssignmentsScheduleHint")}
      submitLabel={label}
      successText={t("m05AssignmentsScheduled")}
      reason={false}
      onSubmit={async () =>
        publishAt
          ? run(props, () =>
              apiRequest(assignmentApi(editor.id, "/schedule"), {
                body: {
                  expectedVersion,
                  draftToken,
                  releaseId: editor.release?.id ?? null,
                  publishAt,
                },
              }),
            )
          : { ok: false, code: "VALIDATION_ERROR" }
      }
    >
      <DueField
        label={t("m05AssignmentsPublishAt")}
        value={publishAt}
        timeZone={editor.class.timezone}
        presets={false}
        defaultTime="07:00"
        onChange={setPublishAt}
      />
      <ScheduleSummary editor={editor} value={value} publishAt={publishAt} />
    </ActionDialog>
  );
}

type DueMode = "KEEP" | "CLASS" | "SUBMITTED";

/**
 * Đăng bản sửa của bài đã giao. "Sửa lỗi nhỏ" không ảnh hưởng bài đã nộp; "Đổi
 * yêu cầu" báo cho học viên và cho chọn hạn mới.
 */
export function ReviseDialog(props: Common) {
  const t = useTranslations();
  const ids = useId();
  const { editor, expectedVersion, draftToken, onOpenChange } = props;
  // Chỉ đổi cài đặt xem lại (reveal) thì đề không đổi, vẫn được chọn thay đổi nhỏ.
  const withoutReveal = (quiz: object | null | undefined) =>
    quiz ? { ...quiz, reveal: undefined } : null;
  const quizChanged =
    JSON.stringify(withoutReveal(editor.currentQuiz)) !==
    JSON.stringify(withoutReveal(props.value.quiz));
  const [kind, setKind] = useState<"MINOR" | "MAJOR">(
    quizChanged ? "MAJOR" : "MINOR",
  );
  const [mode, setMode] = useState<DueMode>("KEEP");
  const [dueAt, setDueAt] = useState<string | null>(null);
  const major = kind === "MAJOR";
  const kinds = [
    {
      id: "MINOR" as const,
      title: t("m05AssignmentsMinor"),
      hint: t("m05AssignmentsMinorHint"),
    },
    {
      id: "MAJOR" as const,
      title: t("m05AssignmentsMajor"),
      hint: t("m05AssignmentsMajorHint"),
    },
  ];
  const modes: Array<{ id: DueMode; label: string }> = [
    { id: "KEEP", label: t("m05AssignmentsDueKeep") },
    { id: "CLASS", label: t("m05AssignmentsDueClass") },
    ...(editor.submittedCount
      ? [
          {
            id: "SUBMITTED" as const,
            label: t("m05AssignmentsDueSubmitted", {
              count: editor.submittedCount,
            }),
          },
        ]
      : []),
  ];
  return (
    <ActionDialog
      open
      onOpenChange={onOpenChange}
      title={t("m05AssignmentsReviseTitle")}
      description={t("m05AssignmentsReviseHint")}
      submitLabel={t("m05AssignmentsRevise")}
      successText={t("m05AssignmentsRevised")}
      reason={false}
      onSubmit={(form) =>
        run(props, () =>
          apiRequest(assignmentApi(editor.id, "/revise"), {
            body: {
              expectedVersion,
              draftToken,
              changeKind: kind,
              changeNote: String(form.get("note") ?? ""),
              due:
                !major || mode === "KEEP" ? { mode: "KEEP" } : { mode, dueAt },
            },
          }),
        )
      }
    >
      <fieldset className="grid gap-2">
        <legend className="sr-only">{t("m05AssignmentsReviseTitle")}</legend>
        {kinds
          .filter((item) => !quizChanged || item.id === "MAJOR")
          .map((item) => (
            <label
              key={item.id}
              className="flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm hover:bg-muted/50 has-checked:border-primary has-checked:bg-primary/5 has-focus-visible:ring-3 has-focus-visible:ring-ring/50"
            >
              <input
                type="radio"
                name="kind"
                className="mt-0.5 size-4 shrink-0 accent-primary"
                checked={kind === item.id}
                onChange={() => setKind(item.id)}
              />
              <span>
                <span className="block font-medium">{item.title}</span>
                <span className="block text-muted-foreground">{item.hint}</span>
              </span>
            </label>
          ))}
      </fieldset>
      <Field>
        <FieldLabel htmlFor={`${ids}-note`}>
          {major
            ? t("m05AssignmentsChangeNoteRequired")
            : t("m05AssignmentsChangeNote")}
        </FieldLabel>
        <Textarea
          id={`${ids}-note`}
          name="note"
          rows={2}
          required={major}
          maxLength={1000}
        />
        <FieldDescription>{t("m05AssignmentsChangeNoteHint")}</FieldDescription>
      </Field>
      {major ? (
        <fieldset className="grid gap-1">
          <legend className="mb-1 text-sm font-medium">
            {t("m05AssignmentsDue")}
          </legend>
          {modes.map((item) => (
            <label
              key={item.id}
              className="flex min-h-10 cursor-pointer items-center gap-3 text-sm"
            >
              <input
                type="radio"
                name="due-mode"
                className="size-4 shrink-0 accent-primary"
                checked={mode === item.id}
                onChange={() => setMode(item.id)}
              />
              {item.label}
            </label>
          ))}
          {mode === "KEEP" ? null : (
            <div className="mt-2">
              <DueField
                label={t("m05AssignmentsNewDue")}
                value={dueAt}
                timeZone={editor.class.timezone}
                clearLabel={
                  mode === "CLASS" ? t("m05AssignmentsDueNoneShort") : undefined
                }
                onChange={setDueAt}
              />
            </div>
          )}
        </fieldset>
      ) : null}
    </ActionDialog>
  );
}
