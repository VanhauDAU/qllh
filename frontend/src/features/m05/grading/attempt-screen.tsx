"use client";
import { type QuizMarks } from "@qllh/domain";
import { teacherVersionSrc } from "@/features/m04/library/library-parts";
import { QuizGrading } from "../quiz/quiz-grading";
import { useQuizLabels } from "../quiz/labels";
import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import {
  ChevronLeft,
  ChevronRight,
  Paperclip,
  Trash2,
  LockKeyhole,
  ArrowRight,
  BookOpen,
  Check,
} from "lucide-react";
import { validateGrade } from "@qllh/domain/client";
import { Button } from "@qllh/ui/components/button";
import { Input } from "@qllh/ui/components/input";
import { Textarea } from "@qllh/ui/components/textarea";
import { cn } from "@qllh/ui/lib/utils";
import Link from "next/link";
import { formatDateTime } from "@/lib/format";
import { DataPanel } from "@/features/portals/shared/data-panel";
import { PageHeader } from "@/features/portals/shared/page-header";
import { BackButton } from "@/features/portals/shared/back-navigation";
import { FileUploader } from "@/features/m04/shared/file-uploader";
import { AssignmentContentView } from "../assignments/content-view";
import { FilePreview } from "@/features/m04/shared/file-preview";
import { useUploads } from "@/features/m04/shared/upload-tray";
import {
  AutosaveConflictNotice,
  AutosaveUnprotectedNotice,
} from "@/components/autosave-conflict-notice";
import { SaveIndicator } from "@/features/m04/program/save-indicator";
import { useVersionedAutosave } from "@/lib/autosave/use-versioned-autosave";
import { apiRequest, useErrorText, useIdempotencyKey } from "@/lib/api-client";
import { assignmentHref, GRADING_PATH, gradingHref } from "../shared/links";
import { SubmissionLink } from "../submissions/submission-content";
import { AssignmentStatus } from "../submissions/assignment-labels";
import {
  draftGradeId,
  gradeValue,
  toVersionedGrade,
  worstSaveStatus,
} from "./grade-draft";
import { fieldStyle, Resource, GradeText, type Attempt } from "./resources";
import {
  NO_ANSWER,
  reviewInFocus,
  ReviewPanel,
  type ReviewAnswer,
} from "./review-panel";
const attemptUrl = (id: string) => `/api/m05/attempts/${id}/grade`;
export function AttemptScreen({ id }: { id: string }) {
  const [pane, setPane] = useState("work");
  // `key`: câu trả lời soạn cho học viên này không theo sang học viên kế tiếp.
  return <AttemptLoader key={id} id={id} pane={pane} setPane={setPane} />;
}
function AttemptLoader({
  id,
  pane,
  setPane,
}: {
  id: string;
  pane: string;
  setPane: (p: string) => void;
}) {
  const [answer, setAnswer] = useState(NO_ANSWER);
  return (
    <Resource<Attempt> url={attemptUrl(id)}>
      {(attempt, refresh) => (
        <Editor
          key={attempt.id + ":" + (attempt.grades[0]?.number ?? 1)}
          data={attempt}
          refresh={refresh}
          pane={pane}
          setPane={setPane}
          answer={answer}
          setAnswer={setAnswer}
        />
      )}
    </Resource>
  );
}
function PreviewFiles({ files }: { files: Attempt["files"] }) {
  const [open, setOpen] = useState<Attempt["files"][number]>();
  return (
    <>
      {files.map((f) => (
        <Button
          className="h-auto min-h-11 max-w-full justify-start text-left whitespace-normal"
          variant="outline"
          key={f.id}
          onClick={() => setOpen(f)}
        >
          <Paperclip />
          <span className="wrap-anywhere">{f.originalName ?? f.extension}</span>
        </Button>
      ))}
      {open && (
        <FilePreview
          open
          onOpenChange={() => setOpen(undefined)}
          name={open.originalName ?? open.extension}
          group={open.formatGroup}
          src={`/api/m04/files/${open.id}`}
          downloadHref={`/api/m04/files/${open.id}?download=1`}
        />
      )}
    </>
  );
}
function Editor({
  data,
  refresh,
  pane,
  setPane,
  answer,
  setAnswer,
}: {
  data: Attempt;
  refresh: () => Promise<unknown>;
  pane: string;
  setPane: (p: string) => void;
  answer: ReviewAnswer;
  setAnswer: (answer: ReviewAnswer) => void;
}) {
  const t = useTranslations(),
    router = useRouter(),
    err = useErrorText(),
    uploads = useUploads();
  const [reason, setReason] = useState(""),
    [failure, setFailure] = useState(""),
    [busy, setBusy] = useState(false);
  const quizLabels = useQuizLabels();
  const locale = useLocale();
  const last = data.grades[0],
    draft = last?.state === "DRAFT" ? last : null;
  const [created, setCreated] = useState<string | null>(null);
  const editable =
    data.canWrite && (!last ? data.current : last.state === "DRAFT");
  const { reviews, review, gone } = reviewInFocus(data, answer);
  /** Đề nghị mà bản sửa này trả lời; chỉ có khi giáo viên đã chọn "Sửa theo đề nghị". */
  const answering = answer.choice === "correct" ? review : undefined;
  const url = attemptUrl(data.id);
  const latest = async () => {
    const r = await apiRequest<Attempt>(url);
    return r.ok ? r.data : null;
  };
  const config = { mode: data.mode, maxScore: data.maxScore };
  const autosave = useVersionedAutosave({
    initial: gradeValue(data),
    version: last?.version ?? 0,
    generation: toVersionedGrade(data).generation,
    staleCode: "GRADE_DRAFT_STALE",
    // Một bản sao cho mỗi lần nộp: bản chấm đã trả rồi mở bản sửa thì phần soạn
    // dở vẫn tìm lại được, nhưng phải chọn chứ không tự ghi vào bản sửa.
    backupKey: `m05-grade:${data.id}`,
    remote: toVersionedGrade(data),
    fetchLatest: async () => {
      const d = await latest();
      if (!d) return null;
      // Vừa được trả ở nơi khác: màn hình phải hiện kết quả đã trả.
      if (d.grades[0]?.state !== "DRAFT") await refresh();
      return toVersionedGrade(d);
    },
    save: async (v, version, generation) => {
      const gradeId = draftGradeId(generation);
      if (gradeId === undefined)
        return { ok: false, code: "GRADE_DRAFT_STALE" };
      const score = v.score.trim() === "" ? null : Number(v.score);
      const problem = validateGrade(
        config,
        { ...v, score },
        { complete: false },
      );
      if (problem) return { ok: false, code: problem.code };
      const r = await apiRequest<{ id: string; version: number }>(
        url + "/draft",
        {
          method: "PUT",
          body: {
            ...v,
            score,
            gradeId,
            expectedVersion: version,
          },
        },
      );
      if (!r.ok) return r;
      setCreated(r.data.id);
      return {
        ok: true,
        data: { version: r.data.version, generation: r.data.id },
      };
    },
  });
  const note = useVersionedAutosave({
    initial: data.note?.body ?? "",
    version: data.note?.version ?? 0,
    staleCode: "GRADE_DRAFT_STALE",
    backupKey: `m05-private:${data.id}`,
    remote: { value: data.note?.body ?? "", version: data.note?.version ?? 0 },
    fetchLatest: async () => {
      const d = await latest();
      return d
        ? { value: d.note?.body ?? "", version: d.note?.version ?? 0 }
        : null;
    },
    save: (body, expectedVersion) =>
      apiRequest(`/api/m05/attempts/${data.id}/private-note`, {
        method: "PUT",
        body: { body, expectedVersion },
      }),
  });
  const key = useIdempotencyKey();
  const params = useSearchParams();
  const scope = params.size ? "?" + params.toString() : "";
  const queueHref = GRADING_PATH + scope;
  const navigateTo = (id: string) => gradingHref(id) + scope;
  const filter = params.get("loc");
  const remaining = data.remaining.filter(
    (r) =>
      r.id !== data.id &&
      (!(
        filter === "ungraded" ||
        filter === "drafts" ||
        filter === "disputes"
      ) ||
        r[filter]),
  );
  const pos = data.order.indexOf(data.id);
  const prev = pos > 0 ? data.order[pos - 1] : undefined,
    next = data.order[pos + 1];
  async function go(to: string | undefined, queue = false) {
    if (!to && !queue) return;
    if ((await autosave.flush()) && (await note.flush()))
      router.push(to ? navigateTo(to) : queueHref);
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      const el = e.target;
      if (
        el instanceof Element &&
        el.closest("input,textarea,select,[contenteditable=true],[role=dialog]")
      )
        return;
      if (e.altKey || e.metaKey || e.ctrlKey || e.repeat || busy) return;
      const to =
        e.key.toLowerCase() === "j"
          ? next
          : e.key.toLowerCase() === "k"
            ? prev
            : null;
      if (to) {
        e.preventDefault();
        void go(to);
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  const { value, update } = autosave;
  const score = value.score.trim() === "" ? null : Number(value.score);
  function updateQuizMarks(quizMarks: QuizMarks) {
    const complete = data.quiz?.questions.every(({ id }) =>
      Object.hasOwn(quizMarks, id),
    );
    update({
      ...value,
      quizMarks,
      score: complete
        ? String(
            Object.values(quizMarks).reduce(
              (sum, mark) => sum + mark.points,
              0,
            ) / 100,
          )
        : "",
    });
  }
  const problem = validateGrade(
    config,
    { ...value, score },
    { complete: true },
  );
  const needsReason = (last?.number ?? 1) > 1;
  const previousResult = data.grades.find(
    (grade) => grade.state === "RETURNED",
  );
  const quizReasonsMissing =
    !needsReason &&
    data.quiz?.questions.some(({ id }) => {
      const mark = value.quizMarks?.[id];
      const calculated = data.quizAutoScores[id];
      return (
        mark &&
        !mark.reason.trim() &&
        calculated != null &&
        calculated !== mark.points
      );
    });
  const block = quizReasonsMissing
    ? quizLabels.reason
    : problem
      ? problem.code === "SCORE_OUT_OF_RANGE"
        ? t("m05GradingLimit", { max: data.maxScore ?? "" })
        : t("m05GradingComplete")
      : needsReason && !reason.trim()
        ? t("m05GradingReason")
        : gone
          ? t("m05GradingReviewGone")
          : answer.choice === "keep"
            ? t("m05GradingReviewKeepChosen")
            : answering && !answer.reply.trim()
              ? t("m05GradingReply")
              : uploads.busy
                ? t("m04UploadStatusChecking")
                : "";
  async function ensureGradeDraft() {
    const id = draftGradeId(autosave.generation());
    if (id === undefined) return null;
    if (id) return { id, version: autosave.version(), createdNow: false };

    const result = await apiRequest<{ id: string; version: number }>(
      url + "/draft",
      {
        method: "PUT",
        body: { ...value, score, gradeId: null, expectedVersion: 0 },
      },
    );
    if (!result.ok) {
      setFailure(err(result.code));
      if (result.code === "GRADE_DRAFT_STALE") await refresh();
      return null;
    }
    setCreated(result.data.id);
    return { ...result.data, createdNow: true };
  }

  async function publish() {
    if (busy || block) return;
    setBusy(true);
    setFailure("");
    try {
      if (!(await autosave.flush()) || !(await note.flush())) return;
      const pendingGrade = await ensureGradeDraft();
      if (!pendingGrade) return;
      const gradeId = pendingGrade.id;
      const command = {
        expectedVersion: pendingGrade.version,
        changeReason: reason,
      };
      const to = answering
        ? `/api/m05/disputes/${answering.id}/correct`
        : `/api/m05/grades/${gradeId}/return`;
      const body = answering
        ? { ...command, gradeId, response: answer.reply }
        : command;
      const res = await apiRequest(to, {
        idempotencyKey: key.keyFor([to, body]),
        body,
      });
      if (res.ok && answering && reviews.length > 1) {
        // Lần nộp này còn đề nghị khác đang chờ: ở lại trả lời tiếp.
        setAnswer(NO_ANSWER);
        await refresh();
      } else if (res.ok) {
        const nextItem =
          remaining.find((r) => data.order.indexOf(r.id) > pos) ?? remaining[0];
        router.push(nextItem ? navigateTo(nextItem.id) : queueHref);
      } else {
        setFailure(err(res.code));
        if (res.code === "DISPUTE_NOT_PENDING" || pendingGrade.createdNow)
          await refresh();
      }
    } finally {
      setBusy(false);
    }
  }
  async function correct() {
    if (!last) return false;
    const r = await apiRequest(`/api/m05/grades/${last.id}/correct`, {
      body: {},
    });
    if (!r.ok) setFailure(err(r.code));
    // Máy khác vừa mở bản sửa: tải lại để thấy bản đó.
    if (r.ok || r.code === "GRADE_DRAFT_STALE") await refresh();
    return r.ok;
  }
  const openCorrection = async () =>
    last?.state === "DRAFT" || (await correct());
  const gradeId = created ?? draft?.id;
  /** Kết quả đã trả ở nơi khác trong lúc phần soạn ở đây chưa lưu được. */
  const leftover =
    !editable && (autosave.conflict || autosave.status === "error");
  const displayedMarks = !editable && last ? last.quizMarks : value.quizMarks;
  const quizPoints = data.quiz?.questions.reduce(
    (total, q) => total + (displayedMarks?.[q.id]?.points ?? 0),
    0,
  );
  const assessed =
    data.quiz?.questions.filter(({ id }) => displayedMarks?.[id] !== undefined)
      .length ?? 0;
  const headerScore =
    last?.state === "RETURNED" && !editable
      ? last.score
      : data.quiz
        ? assessed > 0
          ? (quizPoints ?? 0) / 100
          : null
        : problem?.code === "SCORE_OUT_OF_RANGE"
          ? null
          : score;
  const time = (date: string | null) =>
    formatDateTime(date, locale, data.timeZone);
  return (
    <div
      className={cn(
        "min-w-0 pb-3",
        editable && pane === "grade" && "max-md:pb-28",
      )}
    >
      <BackButton fallbackHref={queueHref} fallbackLabel={t("navGrading")} />
      <PageHeader
        className="mb-3 sm:items-center max-md:[&_h1]:text-xl"
        title={<span className="wrap-anywhere">{data.student.name}</span>}
        actions={
          <div className="flex min-w-0 flex-wrap items-center gap-3">
            {data.mode === "NUMERIC" && (
              <section
                aria-label={t("m05GradingTotalScore")}
                className="grid gap-0.5 rounded-md border border-primary/20 bg-primary/5 px-3 py-2 sm:px-4"
              >
                <p className="text-xs font-medium text-muted-foreground">
                  {draft && needsReason
                    ? t("m05GradingDraftScore")
                    : last?.state === "RETURNED"
                      ? t("m05GradingReturnedScore")
                      : t("m05GradingTotalScore")}
                </p>
                <p className="text-2xl font-semibold tracking-tight tabular-nums text-primary">
                  {headerScore ?? "—"}{" "}
                  <span className="text-sm font-normal text-muted-foreground">
                    / {data.maxScore}
                  </span>
                </p>
                {draft && needsReason && previousResult?.score != null && (
                  <p className="text-xs text-muted-foreground">
                    {t("m05GradingPreviousScore", {
                      score: previousResult.score,
                      max: data.maxScore ?? "",
                    })}
                  </p>
                )}
                {data.quiz && (
                  <p className="text-xs text-muted-foreground">
                    {t("m05GradingQuestionProgress", {
                      done: assessed,
                      total: data.quiz.questions.length,
                    })}
                  </p>
                )}
              </section>
            )}
            <div className="flex items-center gap-1.5">
              <Button
                className="size-11"
                variant="outline"
                aria-label={t("m05GradingPrev")}
                disabled={!prev || busy}
                onClick={() => void go(prev)}
              >
                <ChevronLeft />
              </Button>
              <span className="min-w-12 text-center text-sm tabular-nums">
                {Math.max(pos + 1, 1)} / {data.order.length}
              </span>
              <Button
                className="size-11"
                variant="outline"
                aria-label={t("m05GradingForward")}
                disabled={!next || busy}
                onClick={() => void go(next)}
              >
                <ChevronRight />
              </Button>
            </div>
          </div>
        }
      />
      <section
        aria-label={t("m05GradingAttemptDetails")}
        className="mb-4 grid gap-3 rounded-md border bg-card px-4 py-3"
      >
        <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <Link
              className="text-sm font-semibold wrap-anywhere underline-offset-4 hover:underline"
              href={assignmentHref(data.assignmentId, "bai-nop")}
            >
              {data.title}
            </Link>
            <p className="text-xs text-muted-foreground wrap-anywhere">
              {data.assignmentCode} · {data.className} ·{" "}
              {data.student.studentCode}
            </p>
          </div>
          <span className="rounded-sm bg-muted px-2 py-1 text-xs font-medium">
            {last?.state === "RETURNED"
              ? t("m05GradingStats_returned")
              : draft || created
                ? t("m05GradingDrafts")
                : t("m05GradingStats_ungraded")}
          </span>
        </div>
        <dl className="flex min-w-0 flex-wrap items-end gap-x-5 gap-y-3 border-t pt-2 text-sm">
          <div>
            <dt className="text-xs text-muted-foreground">
              {t("m05GradingSubmittedAt")}
            </dt>
            <dd className="flex flex-wrap items-center gap-2">
              {time(data.submittedAt)}
              {data.late && <AssignmentStatus label="SUBMITTED_LATE" />}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">
              {t("m05SubmissionsHistory")}
            </dt>
            <dd>
              {data.attempts.length > 1 ? (
                <select
                  aria-label={t("m05SubmissionsHistory")}
                  className="min-h-9 max-w-full rounded-sm border bg-background px-1.5"
                  value={data.id}
                  disabled={busy}
                  onChange={(event) => void go(event.target.value)}
                >
                  {data.attempts.map((attempt) => (
                    <option key={attempt.id} value={attempt.id}>
                      {t("m05SubmissionsAttempt", { number: attempt.number })}
                    </option>
                  ))}
                </select>
              ) : (
                t("m05SubmissionsAttempt", { number: data.number })
              )}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">
              {t("m05AssignmentsMaxScore")}
            </dt>
            <dd>{data.maxScore ?? t(`m05GradeMode_${data.mode}`)}</dd>
          </div>
          {data.quiz?.assessment?.trackTabSwitches && (
            <div>
              <dt className="text-xs text-muted-foreground">
                {quizLabels.tabEvents}
              </dt>
              <dd>{data.quizTabSwitches}</dd>
            </div>
          )}
        </dl>
      </section>
      <div className="mb-3 grid grid-cols-2 rounded-md bg-muted p-1 md:hidden">
        {["work", "grade"].map((p) => (
          <Button
            key={p}
            variant={p === pane ? "outline" : "ghost"}
            className="min-h-11"
            aria-pressed={p === pane}
            onClick={() => setPane(p)}
          >
            {t(p === "work" ? "m05GradingWork" : "m05GradingPanel")}
          </Button>
        ))}
      </div>
      <div className="grid items-start gap-4 md:grid-cols-[minmax(0,1.5fr)_minmax(17rem,1fr)]">
        <div className={cn("min-w-0", pane === "grade" && "hidden md:block")}>
          <DataPanel className="rounded-md" title={t("m05GradingWork")}>
            <div className="grid gap-4 p-4 sm:p-5" onBlur={autosave.onBlur}>
              <details className="rounded-sm border bg-muted/30 px-3">
                <summary className="min-h-11 cursor-pointer py-3 text-sm font-medium">
                  <BookOpen className="mr-2 inline size-4" aria-hidden />
                  {t("m05SubmissionsPrompt")} ·{" "}
                  {t("m05GradingRevision", { number: data.revisionNumber })}
                </summary>
                <AssignmentContentView
                  body={data.prompt}
                  files={data.promptFiles}
                  links={data.promptLinks}
                  className="pb-3"
                />
              </details>
              {data.text && (
                <p className="text-base leading-relaxed whitespace-pre-wrap wrap-anywhere">
                  {data.text}
                </p>
              )}
              {data.links.map((link, index) => (
                <SubmissionLink key={index} link={link} />
              ))}
              {data.files.length > 0 && (
                <section className="grid gap-2">
                  <h3 className="text-sm font-semibold">
                    {t("m05GradingWorkFiles")}
                  </h3>
                  <PreviewFiles files={data.files} />
                </section>
              )}
              {!data.quiz &&
                !data.text &&
                !data.links.length &&
                !data.files.length && (
                  <p className="text-sm text-muted-foreground">
                    {t("m05GradingEmptyWork")}
                  </p>
                )}
              {data.quiz && (
                <section className="grid min-w-0 gap-3">
                  <h3 className="font-semibold">
                    {t("m05GradingQuestionReview")}
                  </h3>
                  <QuizGrading
                    quiz={data.quiz}
                    answers={data.quizAnswers}
                    marks={displayedMarks ?? {}}
                    automatic={data.quizAutoScores}
                    correcting={needsReason}
                    onChange={editable && !busy ? updateQuizMarks : undefined}
                    resolveMedia={(id) =>
                      data.promptFiles.some(
                        (file) =>
                          file.versionId === id && file.fileState === "READY",
                      )
                        ? teacherVersionSrc(id)
                        : undefined
                    }
                  />
                </section>
              )}
              <Button
                type="button"
                variant="outline"
                className="min-h-11 md:hidden"
                onClick={() => setPane("grade")}
              >
                {t("m05GradingOpenPanel")} <ChevronRight aria-hidden />
              </Button>
            </div>
          </DataPanel>
        </div>
        <div
          className={cn(
            "min-w-0 space-y-3 md:sticky md:top-16 md:max-h-[calc(100dvh-5rem)] md:overflow-y-auto md:pb-1",
            pane === "work" && "hidden md:block",
          )}
        >
          <ReviewPanel
            data={data}
            answer={answer}
            setAnswer={setAnswer}
            openCorrection={openCorrection}
            refresh={refresh}
            busy={busy}
          />
          <DataPanel className="rounded-md" title={t("m05GradingPanel")}>
            <div className="grid gap-4 p-4 sm:p-5" onBlur={autosave.onBlur}>
              {!editable && last ? (
                <div>
                  {data.mode !== "NUMERIC" && (
                    <p className="text-2xl font-semibold text-primary">
                      <GradeText
                        grade={{
                          ...config,
                          score: last.score,
                          passed: last.passed,
                        }}
                      />
                    </p>
                  )}
                  {last.returnedAt && (
                    <p className="mb-2 text-xs text-muted-foreground">
                      {t("m05GradingReturnedAt", {
                        time: time(last.returnedAt),
                      })}
                    </p>
                  )}
                  <p className="whitespace-pre-wrap wrap-anywhere">
                    {last.feedback}
                  </p>
                  <PreviewFiles files={last.files} />
                  {data.canWrite && last.state === "RETURNED" && (
                    <Button
                      variant="outline"
                      className="mt-3 min-h-11"
                      onClick={() => void correct()}
                    >
                      {t("m05GradingCorrect")}
                    </Button>
                  )}
                </div>
              ) : editable ? (
                <>
                  <fieldset
                    disabled={busy}
                    className="grid min-w-0 grid-cols-1 gap-4"
                  >
                    {data.mode === "NUMERIC" && !data.quiz && (
                      <label className={cn(fieldStyle, "grid-cols-1")}>
                        {t("m05GradingScore")}
                        <span className="flex min-w-0 items-baseline gap-2">
                          <Input
                            type="number"
                            inputMode="decimal"
                            step="0.01"
                            min="0"
                            max={data.maxScore ?? undefined}
                            className="h-14 w-0 min-w-0 max-w-32 flex-1 text-center text-3xl! font-semibold tabular-nums"
                            value={value.score}
                            aria-invalid={
                              problem?.code === "SCORE_OUT_OF_RANGE"
                            }
                            onChange={(e) =>
                              update({ ...value, score: e.target.value })
                            }
                          />
                          <span className="shrink-0 text-xl text-muted-foreground">
                            /{data.maxScore}
                          </span>
                        </span>
                        {problem?.code === "SCORE_OUT_OF_RANGE" && (
                          <span
                            role="alert"
                            className="text-sm text-destructive"
                          >
                            {t("m05GradingLimit", { max: data.maxScore ?? "" })}
                          </span>
                        )}
                      </label>
                    )}
                    {data.mode === "PASS_FAIL" && (
                      <div className="grid grid-cols-2 gap-2">
                        {[true, false].map((v) => (
                          <Button
                            key={String(v)}
                            variant="outline"
                            aria-pressed={value.passed === v}
                            className={cn(
                              "min-h-11",
                              value.passed === v &&
                                "border-primary bg-primary/10",
                            )}
                            onClick={() => update({ ...value, passed: v })}
                          >
                            {value.passed === v && <Check />}
                            {t(v ? "m05GradingPASSED" : "m05GradingFAILED")}
                          </Button>
                        ))}
                      </div>
                    )}
                    <label className={fieldStyle}>
                      {t("m05GradingFeedback")}
                      <Textarea
                        rows={4}
                        maxLength={data.limits["grading.feedback_max_chars"]}
                        value={value.feedback}
                        onChange={(e) =>
                          update({ ...value, feedback: e.target.value })
                        }
                      />
                    </label>
                    {needsReason && (
                      <label className={fieldStyle}>
                        {t("m05GradingReason")}
                        <Input
                          value={reason}
                          maxLength={1000}
                          onChange={(e) => setReason(e.target.value)}
                        />
                        {data.quiz && (
                          <span className="text-xs font-normal text-muted-foreground">
                            {t("m05GradingReasonCoversQuiz")}
                          </span>
                        )}
                      </label>
                    )}
                    {Boolean(draft?.files.length) && (
                      <h3 className="text-sm font-semibold">
                        {t("m05GradingFeedbackFiles")}
                      </h3>
                    )}
                    {draft?.files.map((file) => (
                      <div
                        className="flex min-w-0 items-center gap-2"
                        key={file.id}
                      >
                        <div className="min-w-0 flex-1">
                          {file.status === "READY" ? (
                            <PreviewFiles files={[file]} />
                          ) : (
                            <span className="text-sm wrap-anywhere">
                              {file.originalName} ·{" "}
                              {t(
                                file.status === "REJECTED"
                                  ? "m05SubmissionsFileMissing"
                                  : "m04UploadStatusChecking",
                              )}
                            </span>
                          )}
                        </div>
                        <Button
                          variant="ghost"
                          className="min-h-11"
                          aria-label={t("m05SubmissionsRemoveFile", {
                            name: file.originalName ?? file.extension,
                          })}
                          onClick={async () => {
                            if (!(await autosave.flush())) return;
                            const r = await apiRequest(
                              `/api/m05/grades/${draft.id}/files/${file.id}`,
                              {
                                method: "DELETE",
                                body: { expectedVersion: autosave.version() },
                              },
                            );
                            if (r.ok) await refresh();
                            else setFailure(err(r.code));
                          }}
                        >
                          <Trash2 />
                        </Button>
                      </div>
                    ))}
                    {gradeId ? (
                      <FileUploader
                        variant="compact"
                        className="[&_button]:border [&_button]:bg-background [&_button]:text-foreground"
                        disabled={Boolean(
                          draft &&
                          draft.files.length >=
                            data.limits["grading.attachment_max_files"],
                        )}
                        disabledReason={t("err_SUBMISSION_LIMIT")}
                        purpose="GRADE_FILE"
                        context={{ gradeRevisionId: gradeId }}
                        onReady={() => void refresh()}
                        label={t("m05GradingFile")}
                      />
                    ) : (
                      <Button
                        variant="outline"
                        className="min-h-11"
                        onClick={async () => {
                          if (!(await autosave.flush())) return;
                          if (await ensureGradeDraft()) await refresh();
                        }}
                      >
                        <Paperclip />
                        {t("m05GradingFile")}
                      </Button>
                    )}
                  </fieldset>
                </>
              ) : (
                <p>{t("m05GradingReadOnly")}</p>
              )}
              {data.grades.filter((grade) => grade.state === "RETURNED")
                .length > 1 && (
                <details className="rounded-sm border bg-muted/25 px-3">
                  <summary className="min-h-11 cursor-pointer py-3 text-sm font-medium">
                    {t("m05GradingHistory")}
                  </summary>
                  <ul className="divide-y">
                    {data.grades
                      .filter((grade) => grade.state === "RETURNED")
                      .map((grade) => (
                        <li key={grade.id} className="grid gap-1 py-2 text-sm">
                          <div className="flex flex-wrap justify-between gap-1">
                            <span>
                              {t("m05GradingGradeRevision", {
                                number: grade.number,
                              })}
                            </span>
                            <span className="font-medium">
                              <GradeText
                                grade={{
                                  ...config,
                                  score: grade.score,
                                  passed: grade.passed,
                                }}
                              />
                            </span>
                          </div>
                          {grade.returnedAt && (
                            <p className="text-xs text-muted-foreground">
                              {time(grade.returnedAt)}
                            </p>
                          )}
                          {grade.feedback && (
                            <p className="whitespace-pre-wrap wrap-anywhere">
                              {grade.feedback}
                            </p>
                          )}
                          {grade.changeReason && (
                            <p className="text-xs text-muted-foreground wrap-anywhere">
                              {t("m05GradingReason")} · {grade.changeReason}
                            </p>
                          )}
                        </li>
                      ))}
                  </ul>
                </details>
              )}
              <details className="rounded-md border border-dashed bg-muted/60 px-3">
                <summary className="min-h-11 cursor-pointer py-3 text-sm font-medium">
                  <LockKeyhole className="mr-2 inline size-4" />
                  {t("m05GradingNote")}
                </summary>
                <p className="mb-2 text-xs text-muted-foreground">
                  {t("m05GradingPrivacy")}
                </p>
                <Textarea
                  className="mb-3 bg-background"
                  aria-label={t("m05GradingNote")}
                  readOnly={!data.canWrite}
                  maxLength={5000}
                  value={note.value}
                  onChange={(e) => note.update(e.target.value)}
                  onBlur={note.onBlur}
                />
              </details>
              {editable && autosave.conflict && (
                <AutosaveConflictNotice onResolve={autosave.resolve} />
              )}
              {leftover && (
                <div
                  role="alert"
                  className="grid gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-100"
                >
                  <p className="font-medium">{t("m05GradingLeftover")}</p>
                  <div className="max-h-40 overflow-y-auto rounded-lg bg-background/70 p-2 text-foreground">
                    <p className="font-semibold">
                      <GradeText
                        grade={{
                          ...config,
                          score: value.score === "" ? null : value.score,
                          passed: value.passed,
                        }}
                      />
                    </p>
                    <p className="whitespace-pre-wrap wrap-anywhere">
                      {value.feedback}
                    </p>
                  </div>
                  <p className="text-xs">{t("m05GradingLeftoverHint")}</p>
                  <Button
                    variant="outline"
                    className="min-h-11 justify-self-start bg-background text-foreground"
                    onClick={() => void autosave.resolve("server")}
                  >
                    {t("m05GradingLeftoverDrop")}
                  </Button>
                </div>
              )}
              {(autosave.unprotected || note.unprotected) && (
                <AutosaveUnprotectedNotice />
              )}
              {note.conflict && (
                <AutosaveConflictNotice onResolve={note.resolve} />
              )}
              {failure && (
                <p role="alert" className="text-sm text-destructive">
                  {failure}
                </p>
              )}
            </div>
          </DataPanel>
          {editable && (
            <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-20 grid gap-1.5 border-t bg-background/95 px-4 py-2 shadow-sm backdrop-blur md:sticky md:bottom-0 md:rounded-xl md:border md:p-3 max-md:[body:has(button[aria-controls=m04-upload-tray-list])_&]:bottom-[calc(8rem+env(safe-area-inset-bottom))]">
              <div className="flex min-h-4 flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                <SaveIndicator
                  status={worstSaveStatus(autosave.status, note.status)}
                  onRetry={() => {
                    if (autosave.status === "error") autosave.retry();
                    if (note.status === "error") note.retry();
                  }}
                />
                {block && <span>{block}</span>}
                {!block && needsReason && reviews.length > 0 && !answering && (
                  <span>{t("m05GradingReviewWaiting")}</span>
                )}
              </div>
              <div className="grid gap-1 md:grid-cols-1">
                <Button
                  className="h-auto min-h-11 whitespace-normal"
                  disabled={
                    Boolean(block) || busy || autosave.conflict || note.conflict
                  }
                  onClick={() => void publish()}
                >
                  {data.quiz?.returnMode === "AUTO" && !answering
                    ? quizLabels.finish
                    : t(answering ? "m05GradingNextReply" : "m05GradingNext")}
                  <ArrowRight />
                </Button>
                <Button
                  variant="ghost"
                  className="min-h-11"
                  disabled={busy}
                  onClick={() => void go(next, true)}
                >
                  {t("m05GradingLater")}
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
