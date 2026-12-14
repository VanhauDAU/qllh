"use client";

import {
  defaultQuizAssessment,
  emptyQuiz,
  quizQuestionOrder,
  quizTotal,
  quizTextLength,
  type Quiz,
} from "@qllh/domain";
import { QuizAuthor, type WorkbookPreview } from "../../quiz/quiz-author";
import { useQuizLabels } from "../../quiz/labels";
import { quizEditorIssues, quizIssueText } from "../../quiz/quiz-issues";
import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useNow, useTranslations } from "next-intl";
import {
  CalendarClock,
  ChevronDown,
  ClipboardList,
  CloudOff,
  Eye,
  ListChecks,
  Lock,
  Send,
  Trash2,
  TriangleAlert,
  Undo2,
} from "lucide-react";
import { classAllows, type AssignmentIssue } from "@qllh/domain/client";
import { Button } from "@qllh/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@qllh/ui/components/dropdown-menu";
import { Input } from "@qllh/ui/components/input";
import { Skeleton } from "@qllh/ui/components/skeleton";
import { toast } from "@qllh/ui/components/sonner";
import { Textarea } from "@qllh/ui/components/textarea";
import { cn } from "@qllh/ui/lib/utils";
import {
  AutosaveConflictNotice,
  AutosaveUnprotectedNotice,
} from "@/components/autosave-conflict-notice";
import { LoadError } from "@/features/m02/classrooms/list-parts";
import { SaveIndicator } from "@/features/m04/program/save-indicator";
import { ActionDialog } from "@/features/portals/shared/action-dialog";
import {
  BackButton,
  forgetCurrentPage,
} from "@/features/portals/shared/back-navigation";
import { useLiveRefresh } from "@/features/realtime/use-live-refresh";
import { apiRequest, useErrorText, type ApiResult } from "@/lib/api-client";
import { useApiQuery } from "@/lib/api-query";
import { isOutageError } from "@/lib/autosave/draft-backup";
import { useVersionedAutosave } from "@/lib/autosave/use-versioned-autosave";
import { formatDateTime } from "@/lib/format";
import {
  assignmentEditorHref,
  assignmentHref,
  ASSIGNMENTS_PATH,
} from "../../shared/links";
import { card, StageBadge } from "../labels";
import { scheduleFailure } from "../schedule-feedback";
import {
  assignmentApi,
  type AssignmentEditorView,
  type AssignmentFileView,
} from "../types";
import {
  draftIssues,
  toDraftValue,
  toPayload,
  type DraftValue,
} from "./draft-value";
import { FilesSection } from "./files-section";
import { LinksSection } from "./links-section";
import { PreviewDialog } from "./preview-dialog";
import {
  PublishDialog,
  ReviseDialog,
  ScheduleDialog,
  ScheduleSummary,
} from "./publish-dialogs";
import { SettingsPanel } from "./settings-panel";

const TITLE_MAX = 150;

const toVersioned = (editor: AssignmentEditorView) => ({
  value: toDraftValue(editor),
  version: editor.version,
  generation: editor.draftToken,
});

/**
 * Trình soạn đề (thiết kế 12.2). Luôn lấy bản mới nhất khi mở, không dùng bản
 * trong bộ nhớ đệm để tránh lệch phiên bản khi tự lưu.
 */
export function AssignmentEditorScreen({
  assignmentId,
}: {
  assignmentId: string;
}) {
  const t = useTranslations();
  const errorText = useErrorText();
  const query = useApiQuery<AssignmentEditorView>(
    assignmentApi(assignmentId, "/draft"),
  );
  // Máy khác vừa lưu hoặc tệp vừa xử lý xong; đang gõ dở thì không bị ghi đè.
  useLiveRefresh(["assignments", "documents"], () => query.refetch());
  // Làm mới ngầm gặp lỗi tạm thời: giữ nguyên trình soạn và phần đang gõ. Hết
  // phiên, mất quyền hay bài đã bị xóa thì không hiện nội dung nữa.
  const outage = Boolean(
    query.error && query.data && isOutageError(query.error.code),
  );
  if (query.error && !outage && !query.isFetching)
    return (
      <>
        <BackButton
          fallbackHref={ASSIGNMENTS_PATH}
          fallbackLabel={t("navAssignments")}
        />
        <LoadError
          message={errorText(query.error.code)}
          onRetry={() => void query.refetch()}
        />
      </>
    );
  if (!query.data || !query.isFetchedAfterMount)
    return (
      <div className="grid gap-4" aria-busy>
        <span className="sr-only">{t("m05AssignmentsLoading")}</span>
        <Skeleton className="h-14 rounded-xl" />
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_21rem]">
          <Skeleton className="h-96 rounded-xl" />
          <Skeleton className="h-96 rounded-xl" />
        </div>
      </div>
    );
  return (
    <Editor
      key={assignmentId}
      editor={query.data}
      outdated={outage}
      refetch={() => query.refetch()}
    />
  );
}

function Editor({
  editor,
  outdated,
  refetch,
}: {
  editor: AssignmentEditorView;
  /** Lần làm mới gần nhất lỗi: dữ liệu đang hiện có thể đã cũ. */
  outdated: boolean;
  refetch: () => Promise<unknown>;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const errorText = useErrorText();
  const ids = useId();
  const now = useNow({ updateInterval: 60_000 });
  const { revising } = editor;
  const quizLabels = useQuizLabels();
  const draftUrl = assignmentApi(editor.id, "/draft");
  const writable =
    editor.workspaceWritable &&
    classAllows("assignments", editor.class.status) &&
    (!revising || editor.stage === "OPEN");
  const canTrash =
    editor.workspaceWritable &&
    classAllows("assignmentTrash", editor.class.status);

  /** Tệp vừa gắn mà máy chủ chưa trả thông tin. */
  const [extra, setExtra] = useState<Record<string, AssignmentFileView>>({});
  const autosave = useVersionedAutosave<DraftValue>({
    initial: toDraftValue(editor),
    version: editor.version,
    generation: editor.draftToken,
    save: async (value, expectedVersion, draftToken) => {
      const result = await apiRequest<{ version: number; draftToken: string }>(
        draftUrl,
        {
          method: "PUT",
          body: { ...toPayload(value, revising), expectedVersion, draftToken },
        },
      );
      return result.ok
        ? {
            ok: true,
            data: {
              version: result.data.version,
              generation: result.data.draftToken,
            },
          }
        : result;
    },
    staleCode: "ASSIGNMENT_DRAFT_STALE",
    fetchLatest: async () => {
      const latest = await apiRequest<AssignmentEditorView>(draftUrl);
      return latest.ok ? toVersioned(latest.data) : null;
    },
    backupKey: writable ? `assignment:${editor.id}` : undefined,
    onSaved: () => {
      if (Object.keys(extra).length) void refetch();
    },
    remote: toVersioned(editor),
  });
  const { value } = autosave;

  // Tệp tải xong gọi lại từ khay tải lên, có thể sau nhiều lần gõ: luôn cộng
  // vào bản mới nhất chứ không phải bản lúc bấm nút tải.
  const latest = useRef(value);
  useEffect(() => {
    latest.current = value;
  }, [value]);
  const set = (patch: Partial<DraftValue>) => {
    latest.current = { ...latest.current, ...patch };
    autosave.update(latest.current);
  };
  const server = new Map(editor.files.map((file) => [file.versionId, file]));
  const files = value.attachments.flatMap(({ versionId, caption }) => {
    const file = server.get(versionId) ?? extra[versionId];
    return file ? [{ ...file, caption }] : [];
  });
  const addFiles = (added: AssignmentFileView[]) => {
    const known = new Set(
      latest.current.attachments.map((item) => item.versionId),
    );
    const fresh = added.filter((file) => !known.has(file.versionId));
    if (!fresh.length) return;
    setExtra((current) => ({
      ...current,
      ...Object.fromEntries(fresh.map((file) => [file.versionId, file])),
    }));
    set({
      attachments: [
        ...latest.current.attachments,
        ...fresh.map((file) => ({ versionId: file.versionId, caption: "" })),
      ],
    });
  };
  const moveFile = (versionId: string, step: -1 | 1) => {
    const next = [...latest.current.attachments];
    const from = next.findIndex((item) => item.versionId === versionId);
    const to = from + step;
    if (from < 0 || to < 0 || to >= next.length) return;
    [next[from], next[to]] = [next[to]!, next[from]!];
    set({ attachments: next });
  };

  const [dialog, setDialog] = useState<
    | "publish"
    | "schedule"
    | "revise"
    | "delete"
    | "discard"
    | "preview"
    | "pinned"
    | "cancel"
    | "recover"
    | null
  >(null);
  const [confirmation, setConfirmation] = useState<{
    editor: AssignmentEditorView;
    value: DraftValue;
    expectedVersion: number;
    draftToken: string | undefined;
  } | null>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const headerAction = useRef<HTMLButtonElement>(null);
  const finalFocus = () =>
    trigger.current?.isConnected ? trigger.current : headerAction.current;
  const openDialog = (next: typeof dialog) => {
    trigger.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    if (next === "delete" || next === "discard")
      setConfirmation({
        editor,
        value: autosave.value,
        expectedVersion: autosave.version(),
        draftToken: autosave.generation(),
      });
    setDialog(next);
  };
  const [changedElsewhere, setChangedElsewhere] = useState(false);
  const release = editor.release;
  const pinnedValue = release && {
    ...release.settings,
    ...release.content,
    attachments: release.attachments.map(({ versionId, caption }) => ({
      versionId,
      caption: caption ?? "",
    })),
  };
  const scheduleChanged =
    pinnedValue && differsFromSchedule(value, pinnedValue);
  const failure = failedReason(editor);
  const [busy, setBusy] = useState(false);
  /** Chỉ nhắc phần còn thiếu sau khi bấm Công bố, hoặc khi hẹn giờ không thành. */
  const [checked, setChecked] = useState(false);
  const failedAt = revising ? null : editor.publishFailedAt;
  const [refused, setRefused] = useState<AssignmentIssue[]>([]);
  const notice = useRef<HTMLDivElement>(null);
  const current = draftIssues(editor, value, files, now);
  const issues =
    checked || failedAt ? [...new Set([...current, ...refused])] : [];
  const quizDetails = value.quiz
    ? quizEditorIssues(value.quiz, files, editor.limits, value.body)
    : [];
  function focusQuizTarget(id: string) {
    const trigger = document.getElementById(`quiz-edit-${id}`);
    if (
      trigger instanceof HTMLButtonElement &&
      trigger.getAttribute("aria-expanded") === "false"
    )
      trigger.click();
    requestAnimationFrame(() => {
      trigger?.scrollIntoView({ block: "center" });
      trigger?.focus({ preventScroll: true });
    });
  }
  const showIssues = (list: AssignmentIssue[]) => {
    setChecked(true);
    setRefused(list);
    requestAnimationFrame(() => {
      notice.current?.scrollIntoView({ block: "center", behavior: "smooth" });
      notice.current?.focus({ preventScroll: true });
    });
  };
  const change = (patch: Partial<DraftValue>) => {
    if (refused.length) setRefused([]);
    set(patch);
  };

  const workbookPath = assignmentApi(editor.id, "/quiz-workbook");
  function changeQuiz(
    quiz: Quiz | null,
    allowedForms?: DraftValue["allowedForms"],
  ) {
    change({
      quiz,
      ...(allowedForms ? { allowedForms } : {}),
      ...(quiz
        ? {
            gradeMode: "NUMERIC",
            maxScore:
              quizTotal(quiz) / 100 || Math.min(10, editor.limits.maxScore),
          }
        : {}),
    });
  }
  async function inspectWorkbook(file: File) {
    if (!(await autosave.flush())) return null;
    const response = await fetch(workbookPath, {
      method: "POST",
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "X-Quiz-Filename": encodeURIComponent(file.name),
      },
      body: file,
    });
    if (!response.ok) return null;
    const result: { data: WorkbookPreview } = await response.json();
    return result.data;
  }
  async function importWorkbook(preview: WorkbookPreview) {
    if (
      !preview.quiz ||
      !(await autosave.flush()) ||
      preview.version !== autosave.version() ||
      preview.draftToken !== autosave.generation()
    )
      return false;
    const currentQuiz = latest.current.quiz ?? emptyQuiz;
    const settings = preview.settings ?? {};
    // Đã có bài nộp khi sửa bản giao thì không đổi cách làm bài.
    const assessmentLocked = revising && editor.submittedCount > 0;
    const quiz: Quiz = {
      ...currentQuiz,
      ...(settings.returnMode ? { returnMode: settings.returnMode } : {}),
      ...(settings.assessment && !assessmentLocked
        ? {
            assessment: {
              ...(currentQuiz.assessment ?? defaultQuizAssessment),
              ...settings.assessment,
            },
          }
        : {}),
      groups: [...currentQuiz.groups, ...preview.quiz.groups],
      questions: quizQuestionOrder({
        groups: [...currentQuiz.groups, ...preview.quiz.groups],
        questions: [...currentQuiz.questions, ...preview.quiz.questions],
      }),
    };
    const body = settings.instructions ?? latest.current.body;
    if (
      quiz.groups.length > 40 ||
      quiz.questions.length > 100 ||
      quizTotal(quiz) / 100 > editor.limits.maxScore ||
      quizTextLength(quiz) + body.length > editor.limits.maxBodyChars
    )
      return false;
    change({
      quiz,
      gradeMode: "NUMERIC",
      maxScore: quizTotal(quiz) / 100 || Math.min(10, editor.limits.maxScore),
      ...(settings.title ? { title: settings.title } : {}),
      ...(settings.instructions !== undefined ? { body } : {}),
    });
    return autosave.flush();
  }

  function stale() {
    setDialog(null);
    setChangedElsewhere(true);
    void refetch();
  }

  /** Chốt đúng bản đang hiện khi mở hộp. Cập nhật từ máy khác sẽ trả 409. */
  async function ask(next: "publish" | "schedule" | "revise" | "cancel") {
    if (next !== "cancel" && !(next === "publish" && release)) {
      const missing = draftIssues(editor, latest.current, files, new Date());
      if (missing.length) return showIssues(missing);
    }
    setChangedElsewhere(false);
    trigger.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    setBusy(true);
    const saved = next === "cancel" || (await autosave.flush());
    setBusy(false);
    if (!saved) return;
    setConfirmation({
      editor,
      value: latest.current,
      expectedVersion: autosave.version(),
      draftToken: autosave.generation(),
    });
    setDialog(next);
  }

  function leave(href: string) {
    forgetCurrentPage();
    router.replace(href);
  }

  function handleFailure() {
    if (!failure) return;
    if (failure.section) {
      const target = document.getElementById(`${ids}-${failure.section}`);
      target?.scrollIntoView({ block: "center" });
      target
        ?.querySelector<HTMLElement>("input, select, button")
        ?.focus({ preventScroll: true });
    } else if (failure.action === "m05AssignmentsSchedule")
      void ask("schedule");
  }

  /**
   * Chuyển bài nháp vào thùng rác / bỏ bản sửa: gửi đúng phiên bản đang thấy, không lưu nốt phần
   * đang gõ trước đó. Nơi khác vừa sửa thì đóng hộp và tải bản mới để giáo viên
   * xem lại, không để bấm tiếp trong hộp cũ mà xóa nhầm bản chưa thấy.
   */
  async function remove(url: string, href: string, withToken: boolean) {
    const result = await autosave.discardWith(async (): Promise<ApiResult> => {
      const done = await apiRequest(url, {
        method: "DELETE",
        body: {
          expectedVersion: confirmation?.expectedVersion ?? autosave.version(),
          ...(withToken
            ? { draftToken: confirmation?.draftToken }
            : {
                draftToken: confirmation?.draftToken,
                releaseId: confirmation?.editor.release?.id ?? null,
              }),
        },
      });
      // Lần trước đã xóa xong nhưng mất câu trả lời.
      return !done.ok && done.code === "ASSIGNMENT_NOT_FOUND"
        ? { ok: true, data: null }
        : done;
    });
    if (result.ok) leave(href);
    else if (
      result.code === "ASSIGNMENT_DRAFT_STALE" ||
      result.code === "ASSIGNMENT_ALREADY_PUBLISHED"
    ) {
      toast.error(errorText(result.code));
      setDialog(null);
      void refetch();
      return { ok: false as const, code: "HANDLED" };
    }
    return result;
  }
  const unsaved =
    autosave.status !== null && autosave.status !== "saved" ? (
      <span className="mt-1 block font-medium text-foreground">
        {t("m05AssignmentsUnsavedLost")}
      </span>
    ) : null;

  const dialogProps = confirmation && {
    ...confirmation,
    onOpenChange: () => setDialog(null),
    onIssues: showIssues,
    onStale: stale,
    finalFocus,
  };
  const bodyNear = value.body.length >= editor.limits.maxBodyChars * 0.8;
  const primary = revising ? (
    <Button
      className="min-h-11"
      disabled={busy || !writable || (!editor.hasDraft && !autosave.status)}
      onClick={() => void ask("revise")}
    >
      <Send aria-hidden />
      {t("m05AssignmentsRevise")}
    </Button>
  ) : release ? null : (
    <Button
      className="min-h-11"
      disabled={busy || !writable}
      onClick={() => void ask("publish")}
    >
      <Send aria-hidden />
      {t("m05AssignmentsPublish")}
    </Button>
  );

  return (
    <div>
      <BackButton
        fallbackHref={revising ? assignmentHref(editor.id) : ASSIGNMENTS_PATH}
        fallbackLabel={
          revising ? t("m05AssignmentsDetail") : t("navAssignments")
        }
        className="mb-3"
      />
      <header
        className={cn(
          card,
          "sticky top-18 z-10 mb-4 flex items-center gap-2 bg-card/95 p-2 pl-3 backdrop-blur sm:gap-3 sm:pl-4",
        )}
      >
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-sm font-semibold sm:text-base">
            {revising
              ? t("m05AssignmentsReviseHeading", { code: editor.code })
              : t("m05AssignmentsDraftHeading", { code: editor.code })}
          </h1>
          <p className="flex min-w-0 items-center gap-x-2 text-xs text-muted-foreground">
            <span className="truncate max-sm:hidden">{editor.class.name}</span>
            {writable ? (
              <SaveIndicator
                status={autosave.status}
                onRetry={autosave.retry}
              />
            ) : null}
          </p>
        </div>
        <span className={release ? "hidden" : "hidden md:block"}>
          <StageBadge stage={editor.stage} />
        </span>
        <Button
          type="button"
          variant="outline"
          className="min-h-11 max-sm:size-11"
          aria-label={t("m05AssignmentsPreview")}
          ref={headerAction}
          onClick={() => openDialog("preview")}
        >
          <Eye aria-hidden />
          <span className="max-sm:hidden">{t("m05AssignmentsPreview")}</span>
        </Button>
        <div className="flex shrink-0 gap-1">
          {primary}
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  variant="outline"
                  size="icon"
                  className="size-11"
                  aria-label={t("m05AssignmentsMoreActions")}
                />
              }
            >
              <ChevronDown aria-hidden />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              {revising ? (
                <DropdownMenuItem
                  variant="destructive"
                  disabled={!editor.hasDraft && !autosave.status}
                  onClick={() => openDialog("discard")}
                >
                  <Undo2 aria-hidden />
                  {t("m05AssignmentsDiscard")}
                </DropdownMenuItem>
              ) : (
                <>
                  <DropdownMenuItem
                    disabled={!writable || outdated || busy}
                    onClick={() => void ask(release ? "publish" : "schedule")}
                  >
                    <CalendarClock aria-hidden />
                    {t(
                      release
                        ? "m05AssignmentsPublish"
                        : "m05AssignmentsSchedule",
                    )}
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    variant="destructive"
                    disabled={!canTrash}
                    onClick={() => openDialog("delete")}
                  >
                    <Trash2 aria-hidden />
                    {t("m05AssignmentsDelete")}
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      <div className="grid grid-cols-1 gap-4">
        {writable ? null : (
          <p className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-900 dark:text-amber-200">
            <Lock aria-hidden className="mt-0.5 size-4 shrink-0" />
            {t("m05AssignmentsReadOnly")}
          </p>
        )}
        {outdated ? (
          <div
            role="status"
            className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-900 dark:text-amber-200"
          >
            <CloudOff aria-hidden className="size-4 shrink-0" />
            <p className="min-w-0 flex-1">{t("m05AssignmentsOutdated")}</p>
            <Button
              variant="outline"
              className="min-h-11 bg-background"
              onClick={() => void refetch()}
            >
              {t("retry")}
            </Button>
          </div>
        ) : null}
        {writable && autosave.unprotected ? (
          <AutosaveUnprotectedNotice />
        ) : null}
        {release ? (
          <section
            className={cn(
              card,
              "flex flex-wrap items-center justify-between gap-3 p-3 sm:p-4",
            )}
          >
            <div className="flex min-w-0 items-start gap-2">
              <CalendarClock aria-hidden className="mt-0.5 size-4 shrink-0" />
              <div className="min-w-0">
                <p className="font-medium">
                  {t("m05AssignmentsScheduledNotice", {
                    time: formatDateTime(
                      release.publishAt,
                      locale,
                      editor.class.timezone,
                    ),
                  })}
                </p>
                {scheduleChanged ? (
                  <p className="mt-1 text-sm text-muted-foreground">
                    {t("m05AssignmentsScheduleChanged")}
                  </p>
                ) : null}
              </div>
            </div>
            <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
              {writable ? (
                <Button
                  className="min-h-11"
                  variant={scheduleChanged ? "default" : "outline"}
                  disabled={outdated || busy}
                  onClick={() => void ask("schedule")}
                >
                  {t("m05AssignmentsReschedule")}
                </Button>
              ) : null}
              <Button
                variant="ghost"
                className="min-h-11"
                onClick={() => openDialog("pinned")}
              >
                {t("m05AssignmentsViewSchedule")}
              </Button>
              {writable ? (
                <Button
                  variant="ghost"
                  className="min-h-11"
                  disabled={outdated || busy}
                  onClick={() => void ask("cancel")}
                >
                  {t("m05AssignmentsUnschedule")}
                </Button>
              ) : null}
            </div>
          </section>
        ) : null}
        {changedElsewhere ? (
          <p role="status" className="rounded-lg border px-3 py-2 text-sm">
            {t("m05AssignmentsScheduleStale")}
          </p>
        ) : null}
        {editor.unappliedChanges ? (
          <section
            className={cn(
              card,
              "flex flex-wrap items-center justify-between gap-3 p-3 sm:p-4",
            )}
          >
            <p className="font-medium">{t("m05AssignmentsUnapplied")}</p>
            <Button
              variant="outline"
              className="min-h-11"
              onClick={() => openDialog("recover")}
            >
              {t("m05AssignmentsUnappliedView")}
            </Button>
          </section>
        ) : null}
        {writable && autosave.conflict ? (
          <AutosaveConflictNotice onResolve={autosave.resolve} />
        ) : null}
        {issues.length || failedAt ? (
          <div
            ref={notice}
            role="alert"
            tabIndex={-1}
            className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm outline-none"
          >
            <TriangleAlert
              aria-hidden
              className="mt-0.5 size-4 shrink-0 text-destructive"
            />
            <div>
              <p className="font-medium">
                {failedAt
                  ? t("m05AssignmentsPublishFailed", {
                      time: formatDateTime(
                        failedAt,
                        locale,
                        editor.class.timezone,
                      ),
                    })
                  : t("m05AssignmentsIssuesTitle")}
              </p>
              {failure ? (
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <p>{t(failure.message)}</p>
                  {writable &&
                  !outdated &&
                  failure.action !== "m05AssignmentsDetail" ? (
                    <Button
                      variant="outline"
                      className="min-h-11"
                      disabled={busy}
                      onClick={handleFailure}
                    >
                      {t(failure.action)}
                    </Button>
                  ) : null}
                </div>
              ) : null}
              {issues.length ? (
                <ul className="mt-1 list-disc space-y-0.5 pl-4">
                  {issues.map((issue) =>
                    issue === "QUIZ_INVALID" && quizDetails.length ? (
                      quizDetails.map((detail, index) => {
                        const target = detail.target;
                        const name = target
                          ? `${target.kind === "question" ? quizLabels.questionNumber : quizLabels.group} ${target.number}`
                          : null;
                        const text = quizIssueText(
                          detail,
                          locale,
                          quizLabels.slots,
                        );
                        return (
                          <li
                            key={`${detail.code}-${target?.id ?? ""}-${index}`}
                          >
                            {target && writable ? (
                              <button
                                type="button"
                                className="min-h-8 text-left underline underline-offset-2 focus-visible:ring-2 focus-visible:ring-ring"
                                onClick={() => focusQuizTarget(target.id)}
                              >
                                <strong>{name}</strong> · {text}
                              </button>
                            ) : (
                              <span>
                                {name ? `${name} · ` : ""}
                                {text}
                              </span>
                            )}
                          </li>
                        );
                      })
                    ) : (
                      <li key={issue}>{t(`m05AssignmentsIssue_${issue}`)}</li>
                    ),
                  )}
                </ul>
              ) : null}
            </div>
          </div>
        ) : null}

        <fieldset
          disabled={!writable}
          onBlur={autosave.onBlur}
          className="grid min-w-0 grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_21rem]"
        >
          <div
            className={cn(
              card,
              "grid grid-cols-1 content-start gap-6 p-4 sm:p-5",
            )}
          >
            <div className="grid gap-1.5">
              <label htmlFor={`${ids}-title`} className="text-sm font-medium">
                {t("m05AssignmentsTitle")}
              </label>
              <Input
                id={`${ids}-title`}
                value={value.title}
                maxLength={TITLE_MAX}
                autoFocus={writable && !editor.content.title}
                aria-invalid={issues.includes("TITLE_REQUIRED") || undefined}
                placeholder={t("m05AssignmentsTitlePlaceholder")}
                className="min-h-11 text-base font-medium"
                onChange={(event) => change({ title: event.target.value })}
              />
            </div>
            {!revising && (editor.quizCreationAllowed || value.quiz) && (
              <fieldset className="grid gap-1.5">
                <legend className="mb-1.5 text-sm font-medium">
                  {quizLabels.format}
                </legend>
                <div className="grid gap-2 sm:grid-cols-2">
                  {(
                    [
                      [
                        "regular",
                        ClipboardList,
                        quizLabels.regular,
                        quizLabels.regularHint,
                      ],
                      [
                        "quiz",
                        ListChecks,
                        quizLabels.interactive,
                        quizLabels.interactiveHint,
                      ],
                    ] as const
                  ).map(([format, Icon, name, hint]) => {
                    const selected =
                      (format === "quiz") === Boolean(value.quiz);
                    return (
                      <label
                        key={format}
                        className={cn(
                          "flex min-h-14 cursor-pointer items-start gap-2.5 rounded-lg border p-3 text-sm outline-none transition-colors hover:border-primary/40 has-focus-visible:ring-2 has-focus-visible:ring-ring",
                          selected && "border-primary/60 bg-primary/5",
                        )}
                      >
                        <input
                          type="radio"
                          name={`${editor.id}-format`}
                          className="sr-only"
                          checked={selected}
                          onChange={() => {
                            if (format === "quiz") changeQuiz(emptyQuiz, []);
                            else if (
                              (!value.quiz?.questions.length &&
                                !value.quiz?.groups.length) ||
                              window.confirm(quizLabels.dropQuiz)
                            )
                              changeQuiz(
                                null,
                                value.allowedForms.length
                                  ? value.allowedForms
                                  : ["TEXT", "FILE"],
                              );
                          }}
                        />
                        <Icon
                          className={cn(
                            "mt-0.5 size-4 shrink-0",
                            selected ? "text-primary" : "text-muted-foreground",
                          )}
                          aria-hidden
                        />
                        <span className="grid gap-0.5">
                          <span className="font-medium">{name}</span>
                          <span className="text-xs leading-snug text-muted-foreground">
                            {hint}
                          </span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            )}
            {value.quiz ? (
              <details
                className="rounded-lg border bg-muted/25"
                open={value.body ? true : undefined}
              >
                <summary className="min-h-11 cursor-pointer rounded-md px-3 py-2.5 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  {quizLabels.instructions}
                  <span className="ml-2 font-normal text-muted-foreground">
                    {quizLabels.optional}
                  </span>
                </summary>
                <div className="grid gap-1.5 border-t px-3 py-3">
                  <Textarea
                    aria-label={quizLabels.instructions}
                    rows={3}
                    value={value.body}
                    placeholder={quizLabels.instructionPlaceholder}
                    maxLength={editor.limits.maxBodyChars}
                    onChange={(event) => change({ body: event.target.value })}
                  />
                  <span className="text-right text-xs tabular-nums text-muted-foreground">
                    {new Intl.NumberFormat(locale).format(value.body.length)} /{" "}
                    {new Intl.NumberFormat(locale).format(
                      editor.limits.maxBodyChars,
                    )}
                  </span>
                </div>
              </details>
            ) : (
              <div className="grid gap-1.5">
                <div className="flex items-end justify-between gap-2">
                  <label
                    htmlFor={`${ids}-body`}
                    className="text-sm font-medium"
                  >
                    {t("m05AssignmentsBody")}
                  </label>
                  <span
                    className={cn(
                      "text-xs tabular-nums",
                      bodyNear
                        ? "text-amber-700 dark:text-amber-300"
                        : "text-muted-foreground",
                    )}
                  >
                    {new Intl.NumberFormat(locale).format(value.body.length)}/
                    {new Intl.NumberFormat(locale).format(
                      editor.limits.maxBodyChars,
                    )}
                  </span>
                </div>
                <Textarea
                  id={`${ids}-body`}
                  value={value.body}
                  maxLength={editor.limits.maxBodyChars}
                  rows={10}
                  aria-invalid={
                    issues.includes("CONTENT_REQUIRED") || undefined
                  }
                  placeholder={t("m05AssignmentsBodyPlaceholder")}
                  className="min-h-56 leading-relaxed"
                  onChange={(event) => change({ body: event.target.value })}
                />
              </div>
            )}
            {value.quiz && (
              <QuizAuthor
                quiz={value.quiz}
                files={files}
                endpoint={workbookPath}
                attachmentAnchor={`${ids}-files`}
                issues={quizDetails}
                onChange={changeQuiz}
                onInspect={inspectWorkbook}
                onImport={importWorkbook}
              />
            )}
            <div id={`${ids}-files`} className="scroll-mt-20">
              <FilesSection
                files={files}
                limits={editor.limits}
                onAdd={addFiles}
                onMove={moveFile}
                onRemove={(versionId) =>
                  change({
                    attachments: latest.current.attachments.filter(
                      (item) => item.versionId !== versionId,
                    ),
                    ...(latest.current.quiz
                      ? {
                          quiz: {
                            ...latest.current.quiz,
                            groups: latest.current.quiz.groups.map((g) => ({
                              ...g,
                              media: g.media.filter(
                                (m) => m.versionId !== versionId,
                              ),
                            })),
                            questions: latest.current.quiz.questions.map(
                              (q) => ({
                                ...q,
                                media: q.media.filter(
                                  (m) => m.versionId !== versionId,
                                ),
                              }),
                            ),
                          },
                        }
                      : {}),
                  })
                }
              />
            </div>
            <LinksSection
              links={value.links}
              max={editor.limits.maxLinks}
              onChange={(links) => change({ links })}
            />
          </div>
          <SettingsPanel
            focusPrefix={ids}
            editor={editor}
            value={value}
            onChange={change}
          />
        </fieldset>
      </div>

      {dialog === "preview" ? (
        <PreviewDialog
          value={value}
          files={files}
          timeZone={editor.class.timezone}
          onOpenChange={() => setDialog(null)}
          finalFocus={finalFocus}
        />
      ) : null}
      {dialog === "publish" && dialogProps ? (
        <PublishDialog
          {...dialogProps}
          onDone={() =>
            release ? void refetch() : leave(assignmentHref(editor.id))
          }
        />
      ) : null}
      {dialog === "schedule" && dialogProps ? (
        <ScheduleDialog {...dialogProps} onDone={() => void refetch()} />
      ) : null}
      {dialog === "revise" && dialogProps ? (
        <ReviseDialog
          {...dialogProps}
          onDone={() => leave(assignmentHref(editor.id, "de-bai"))}
        />
      ) : null}
      {dialog === "pinned" && release && pinnedValue ? (
        <PreviewDialog
          value={pinnedValue}
          files={release.files}
          timeZone={editor.class.timezone}
          scheduled
          finalFocus={finalFocus}
          onOpenChange={() => setDialog(null)}
        />
      ) : null}
      {dialog === "cancel" && confirmation?.editor.release ? (
        <ActionDialog
          open
          compactScroll
          reason={false}
          finalFocus={finalFocus}
          onOpenChange={() => setDialog(null)}
          title={t("m05AssignmentsUnschedule")}
          description={t("m05AssignmentsUnscheduleConfirm")}
          submitLabel={t("m05AssignmentsUnschedule")}
          successText={false}
          onSubmit={async () => {
            const result = await apiRequest(
              assignmentApi(editor.id, "/unschedule"),
              {
                body: {
                  expectedVersion: confirmation.expectedVersion,
                  draftToken: confirmation.draftToken,
                  releaseId: confirmation.editor.release?.id,
                },
              },
            );
            if (result.ok) void refetch();
            if (!result.ok && result.code === "ASSIGNMENT_DRAFT_STALE") {
              stale();
              return { ok: false, code: "HANDLED" };
            }
            return result;
          }}
        />
      ) : null}
      {dialog === "recover" && editor.unappliedChanges ? (
        <ActionDialog
          open
          compactScroll
          reason={false}
          finalFocus={finalFocus}
          onOpenChange={() => setDialog(null)}
          title={t("m05AssignmentsUnapplied")}
          description={t("m05AssignmentsUnappliedHint")}
          submitLabel={t("m05AssignmentsUnappliedCopy")}
          submitDisabled={!writable || outdated}
          successText={false}
          onSubmit={async () => {
            if (!writable || !editor.unappliedChanges)
              return { ok: false, code: "WORKSPACE_LOCKED" };
            if (!(await autosave.flush()))
              return { ok: false, code: "HANDLED" };
            const result = await apiRequest<{ id: string }>(
              assignmentApi(editor.id, "/copy"),
              {
                body: { recoveryReleaseId: editor.unappliedChanges.id },
              },
            );
            if (result.ok) leave(assignmentEditorHref(result.data.id));
            return result;
          }}
        >
          <ScheduleSummary
            editor={editor}
            value={{ ...value, ...editor.unappliedChanges.settings }}
          />
          <ul className="list-disc pl-5 text-sm">
            {editor.unappliedChanges.fields.map((field) => (
              <li key={field}>{t(recoveryLabel[field])}</li>
            ))}
          </ul>
        </ActionDialog>
      ) : null}
      {dialog === "delete" ? (
        <ActionDialog
          open
          onOpenChange={() => setDialog(null)}
          title={t("m05AssignmentsDeleteTitle")}
          description={
            <>
              {t("m05AssignmentsDeleteHint")}
              {confirmation?.editor.release ? (
                <span className="block">
                  {t("m05AssignmentsUnscheduleConfirm")}
                </span>
              ) : null}
              {unsaved}
            </>
          }
          submitLabel={t("m05AssignmentsDelete")}
          successText={t("m05AssignmentsDeleted")}
          destructive
          reason={false}
          onSubmit={() =>
            remove(assignmentApi(editor.id), ASSIGNMENTS_PATH, false)
          }
        />
      ) : null}
      {dialog === "discard" ? (
        <ActionDialog
          open
          onOpenChange={() => setDialog(null)}
          title={t("m05AssignmentsDiscardTitle")}
          description={
            <>
              {t("m05AssignmentsDiscardHint")}
              {unsaved}
            </>
          }
          submitLabel={t("m05AssignmentsDiscard")}
          successText={t("m05AssignmentsDiscarded")}
          destructive
          reason={false}
          onSubmit={() =>
            remove(draftUrl, assignmentHref(editor.id, "de-bai"), true)
          }
        />
      ) : null}
    </div>
  );
}

function failedReason(editor: AssignmentEditorView) {
  return editor.publishFailedAt
    ? scheduleFailure(editor.publishFailureReasons)
    : null;
}

function differsFromSchedule(draft: DraftValue, release: DraftValue) {
  const normalized = (value: DraftValue) =>
    JSON.stringify([
      value.title.trim(),
      value.body,
      value.links.map(({ url, label }) => [url, label]),
      value.gradeMode,
      value.maxScore,
      value.quiz,
      value.kind,
      value.scope,
      value.lessonId,
      value.dueAt,
      value.allowLate,
      value.notifyOnPublish,
      [...value.allowedForms].sort(),
      value.scope === "CLASS" ? [] : [...value.membershipIds].sort(),
      value.attachments.map(({ versionId, caption }) => [
        versionId,
        caption.trim(),
      ]),
    ]);
  return normalized(draft) !== normalized(release);
}

const recoveryLabel = {
  kind: "m05AssignmentsKind",
  scope: "m05AssignmentsAudience",
  membershipIds: "m05AssignmentsSomeStudents",
  lessonId: "m05AssignmentsLesson",
  dueAt: "m05AssignmentsDue",
  allowLate: "m05AssignmentsAllowLate",
  allowedForms: "m05AssignmentsForms",
  notifyOnPublish: "m05AssignmentsNotify",
} as const;
