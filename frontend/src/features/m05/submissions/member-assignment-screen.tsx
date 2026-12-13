"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useLocale, useTranslations } from "next-intl";
import { quizRunDecision, submissionLabel } from "@qllh/domain/client";
import { Button } from "@qllh/ui/components/button";
import { AssignmentResults } from "../grading/member-results-section";
import { Mascot } from "@/features/mascot";
import { BackButton } from "@/features/portals/shared/back-navigation";
import { DataPanel } from "@/features/portals/shared/data-panel";
import { PageHeader } from "@/features/portals/shared/page-header";
import { useLiveRefresh } from "@/features/realtime/use-live-refresh";
import { useErrorText, type ApiResult } from "@/lib/api-client";
import { formatDateTime } from "@/lib/format";
import { MEMBER_ASSIGNMENTS_PATH } from "../shared/links";
import { AssignmentDue, AssignmentStatus } from "./assignment-labels";
import { AssignmentScoring } from "./assignment-scoring";
import { MemberDraftEditor } from "./member-draft-editor";
import { AssignmentPrompt, SubmissionHistory } from "./submission-content";
import { useQuizLabels } from "../quiz/labels";
import { SubmissionLoadError, SubmissionSkeleton } from "./submission-loading";
import {
  loadAssignment,
  writeDraft,
  type StudentAssignment,
  type StudentAttempt,
  type SubmitReceipt,
} from "./submissions-api";
import {
  useAssignmentClock,
  useAssignmentResource,
} from "./use-assignment-resource";

export function MemberAssignmentScreen({
  assignmentId,
  timeZone,
}: {
  assignmentId: string;
  timeZone: string;
}) {
  const t = useTranslations();
  const load = useCallback(() => loadAssignment(assignmentId), [assignmentId]);
  const { state, refresh } = useAssignmentResource(load);
  const hasDraft = Boolean(
    state?.ok &&
    state.data.attempts.some((attempt) => attempt.state === "DRAFT"),
  );
  useLiveRefresh(hasDraft ? [] : ["assignments", "grading"], refresh);
  return (
    <>
      <BackButton
        fallbackHref={MEMBER_ASSIGNMENTS_PATH}
        fallbackLabel={t("navAssignments")}
        className="min-h-11"
      />
      {!state ? (
        <SubmissionSkeleton />
      ) : state.ok ? (
        <AssignmentDetail
          assignment={state.data}
          refresh={refresh}
          timeZone={timeZone}
        />
      ) : (
        <SubmissionLoadError code={state.code} onRetry={refresh} />
      )}
    </>
  );
}

function subscribeFullscreen(change: () => void) {
  document.addEventListener("fullscreenchange", change);
  return () => document.removeEventListener("fullscreenchange", change);
}

function AssignmentDetail({
  assignment,
  timeZone,
  refresh,
}: {
  assignment: StudentAssignment;
  timeZone: string;
  refresh: () => Promise<ApiResult<StudentAssignment>>;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const errorText = useErrorText();
  const now = useAssignmentClock(assignment.now);
  const quizLabels = useQuizLabels();
  const run = assignment.quizRun ?? null;
  const decision = quizRunDecision(assignment.deadlineState, now, run, true);
  const fullscreen = useSyncExternalStore(
    subscribeFullscreen,
    () => Boolean(document.fullscreenElement),
    () => false,
  );
  const [fullscreenUnavailable, setFullscreenUnavailable] = useState(false);
  const ownedFullscreen = useRef(false);
  const wantsFullscreen = run?.settings.fullscreen ?? false;

  useEffect(() => {
    if (!wantsFullscreen) return;
    function sync() {
      if (!document.fullscreenElement) ownedFullscreen.current = false;
    }
    document.addEventListener("fullscreenchange", sync);
    return () => {
      document.removeEventListener("fullscreenchange", sync);
      if (
        ownedFullscreen.current &&
        document.fullscreenElement === document.documentElement
      )
        void document.exitFullscreen().catch(() => {});
    };
  }, [wantsFullscreen]);

  function enterFullscreen() {
    if (!wantsFullscreen || document.fullscreenElement) return;
    if (
      !document.fullscreenEnabled ||
      !document.documentElement.requestFullscreen
    ) {
      setFullscreenUnavailable(true);
      return;
    }
    setFullscreenUnavailable(false);
    void document.documentElement
      .requestFullscreen({ navigationUI: "hide" })
      .then(() => {
        ownedFullscreen.current = true;
      })
      .catch(() => setFullscreenUnavailable(true));
  }

  const [opening, setOpening] = useState(false);
  const [openError, setOpenError] = useState<string>();
  const [completed, setCompleted] = useState<StudentAttempt>();
  const celebration = useRef<HTMLDivElement>(null);
  const draft = assignment.attempts.find(
    (attempt) =>
      attempt.state === "DRAFT" && attempt.attemptId !== completed?.attemptId,
  );
  const current = assignment.attempts.find((attempt) => attempt.isCurrent);
  const syncingSubmission =
    !!completed &&
    !assignment.attempts.some(
      (attempt) =>
        attempt.attemptId === completed.attemptId && attempt.state !== "DRAFT",
    ) &&
    !draft;
  const submittedAttempt = syncingSubmission ? completed : current;
  const expired = Boolean(
    draft && run?.expiresAt && now.getTime() >= Date.parse(run.expiresAt),
  );
  const fullscreenPaused = Boolean(
    wantsFullscreen &&
    draft &&
    !expired &&
    !fullscreen &&
    !fullscreenUnavailable,
  );

  // Remove any dialog and show the next state before leaving the browser top layer.
  const shouldExitFullscreen = expired || (!draft && !!completed);
  useEffect(() => {
    if (!shouldExitFullscreen || !ownedFullscreen.current) return;
    const frame = requestAnimationFrame(() => {
      if (document.fullscreenElement === document.documentElement)
        void document.exitFullscreen().catch(() => {});
    });
    return () => cancelAnimationFrame(frame);
  }, [shouldExitFullscreen]);
  const label = submissionLabel(
    {
      ...assignment.deadlineState,
      late: assignment.label === "SUBMITTED_LATE",
      returned: assignment.label === "RETURNED",
    },
    now,
  );
  // Bài tương tác luôn có bước "Bắt đầu làm bài" để học viên xem số câu,
  // thời gian và lượt làm trước; bài thường mở nháp ngay như trước.
  const shouldAutoOpen =
    !run &&
    !assignment.quizScoring &&
    decision.allowed &&
    !assignment.currentAttemptId &&
    !draft &&
    !completed;
  const startedOpening = useRef(false);

  const open = useCallback(async () => {
    setOpening(true);
    setOpenError(undefined);
    const result = await writeDraft(assignment.assignmentId, {
      action: "open",
      membershipId: assignment.membershipId,
    });
    if (result.ok) await refresh();
    else setOpenError(result.code);
    setOpening(false);
  }, [assignment.assignmentId, assignment.membershipId, refresh]);

  useEffect(() => {
    if (!shouldAutoOpen || startedOpening.current) return;
    startedOpening.current = true;
    void open();
  }, [open, shouldAutoOpen]);
  useEffect(() => {
    if (completed) celebration.current?.focus();
  }, [completed]);

  function submitted(receipt: SubmitReceipt, snapshot: StudentAttempt) {
    setCompleted({
      ...snapshot,
      submittedAt: receipt.submittedAt,
      late: receipt.late,
      state: "SUBMITTED",
      isCurrent: true,
    });
  }

  const badgeLabel =
    syncingSubmission && completed
      ? completed.late
        ? "SUBMITTED_LATE"
        : "SUBMITTED"
      : label;
  const action = decision.replaces
    ? "m05SubmissionsReplace"
    : assignment.resubmitReason
      ? "m05SubmissionsSendAgain"
      : "m05SubmissionsSubmit";

  const isQuiz = Boolean(assignment.quizScoring);
  const currentRevision = assignment.revisions.find((item) => item.isCurrent);
  const questionCount = currentRevision
    ? assignment.quizzes?.[currentRevision.revisionId]?.questions.length
    : undefined;
  const hasPrompt = Boolean(
    currentRevision &&
    (currentRevision.body.trim() ||
      currentRevision.links.length ||
      currentRevision.attachments.length),
  );
  const startLabel = openError
    ? t("retry")
    : !run && !isQuiz
      ? t(action)
      : assignment.deadlineState.openResubmit
        ? t(action)
        : decision.replaces
          ? quizLabels.editAndResubmit
          : submittedAttempt
            ? quizLabels.retryAttempt
            : quizLabels.startAttempt;

  const actionArea = (
    <div className="grid gap-2">
      {!decision.allowed ? (
        <p className="text-sm text-muted-foreground">
          {decision.reason === "QUIZ_ATTEMPT_LIMIT"
            ? quizLabels.noAttemptsLeft
            : decision.reason === "QUIZ_TIME_EXPIRED"
              ? quizLabels.timeFinished
              : t(`m05SubmitBlocked_${decision.reason}`)}
          {[
            "DEADLINE_PASSED",
            "ASSIGNMENT_CLOSED",
            "ALREADY_SUBMITTED_LATE",
          ].includes(decision.reason)
            ? ` ${t("m05SubmissionsNextAsk")}`
            : null}
        </p>
      ) : opening || syncingSubmission || (shouldAutoOpen && !openError) ? (
        <p role="status" className="text-sm text-muted-foreground">
          {t("loading")}
        </p>
      ) : (
        <Button
          className={
            isQuiz
              ? "min-h-11 w-full sm:w-auto sm:min-w-48 sm:justify-self-start"
              : "min-h-11 w-full"
          }
          type="button"
          variant={isQuiz && submittedAttempt ? "outline" : "default"}
          onClick={() => {
            enterFullscreen();
            void open();
          }}
        >
          {startLabel}
        </Button>
      )}
      {openError ? (
        <p role="alert" className="text-sm text-destructive">
          {errorText(openError)}
        </p>
      ) : null}
    </div>
  );

  const submittedNote = submittedAttempt && (
    <div
      className="flex items-center gap-3 text-sm text-muted-foreground outline-none"
      data-mascot-area=""
      ref={celebration}
      tabIndex={-1}
    >
      <Mascot state="celebrate" size="md" />
      <div className="grid gap-0.5">
        <h2 className="font-semibold text-foreground">
          {t("m05SubmissionsSuccess")}
        </h2>
        <p>
          {t("m05SubmissionsSentAt", {
            time: formatDateTime(
              submittedAttempt.submittedAt,
              locale,
              timeZone,
            ),
          })}
        </p>
      </div>
    </div>
  );

  const fullscreenBar = wantsFullscreen && draft && !expired && (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-card px-3 py-2 text-sm">
      <span>
        {fullscreen
          ? quizLabels.fullscreenActive
          : fullscreenPaused
            ? quizLabels.fullscreenPaused
            : quizLabels.fullscreen}
      </span>
      {!fullscreen && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={enterFullscreen}
        >
          {quizLabels.fullscreen}
        </Button>
      )}
      {fullscreenUnavailable && (
        <p role="status" className="basis-full text-xs text-muted-foreground">
          {quizLabels.fullscreenUnavailable}
        </p>
      )}
    </div>
  );

  const editor = draft && (
    <div hidden={fullscreenPaused}>
      <MemberDraftEditor
        key={draft.attemptId}
        assignment={assignment}
        draft={draft}
        decision={decision}
        now={now}
        timeZone={timeZone}
        refresh={refresh}
        paused={fullscreenPaused}
        onSubmitted={submitted}
      />
    </div>
  );

  const stats = [
    {
      label: quizLabels.introQuestions,
      value: questionCount ?? "—",
    },
    {
      label: quizLabels.total,
      value:
        assignment.quizScoring?.maxScore != null
          ? new Intl.NumberFormat(locale).format(
              Number(assignment.quizScoring.maxScore),
            )
          : "—",
    },
    {
      label: quizLabels.introTime,
      value: run?.settings.minutes
        ? `${run.settings.minutes} ${quizLabels.minutes}`
        : quizLabels.noTimer,
    },
    {
      label: quizLabels.introAttempts,
      value:
        run?.settings.attempts != null
          ? `${Math.max(0, run.settings.attempts - run.submitted)}/${run.settings.attempts}`
          : quizLabels.noTimer,
    },
  ];

  return (
    <section
      className={draft && !isQuiz ? "pb-8 md:pb-0" : undefined}
      data-m05-taking={draft && isQuiz ? "" : undefined}
      data-m05-fullscreen={wantsFullscreen ? "" : undefined}
    >
      <PageHeader
        title={<span className="wrap-anywhere">{assignment.title}</span>}
        className="mb-2!"
      />
      <div className="mb-5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm text-muted-foreground">
        <span className="wrap-anywhere">{assignment.className}</span>
        <AssignmentStatus label={badgeLabel} />
        <AssignmentDue
          dueAt={assignment.dueAt}
          now={now}
          timeZone={timeZone}
          absolute
        />
        {assignment.allowLate ? (
          <span>{t("m05SubmissionsAllowLate")}</span>
        ) : null}
      </div>
      {assignment.resubmitReason ? (
        <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-600/60 dark:bg-amber-400/10 dark:text-amber-100">
          <p className="font-semibold">{t("m05SubmissionsResubmitReason")}</p>
          <p className="mt-1 wrap-anywhere whitespace-pre-wrap">
            {assignment.resubmitReason}
          </p>
        </div>
      ) : null}
      {isQuiz ? (
        draft ? (
          <>
            {fullscreenBar}
            {hasPrompt && (
              <details className="mb-4 rounded-xl border bg-card">
                <summary className="min-h-11 cursor-pointer px-4 py-2.5 text-sm font-medium">
                  {quizLabels.studentInstructions}
                </summary>
                <AssignmentPrompt assignment={assignment} hideTitle />
              </details>
            )}
            {editor}
          </>
        ) : (
          <div className="grid gap-4">
            <div className="grid gap-5 rounded-xl border bg-card p-4 shadow-xs sm:p-6">
              {submittedNote}
              <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {stats.map((item) => (
                  <div
                    key={item.label}
                    className="grid gap-0.5 rounded-lg bg-muted/45 px-3 py-2.5"
                  >
                    <dt className="text-xs text-muted-foreground">
                      {item.label}
                    </dt>
                    <dd className="font-semibold tabular-nums">{item.value}</dd>
                  </div>
                ))}
              </dl>
              {hasPrompt && !submittedAttempt && (
                <div className="grid gap-1.5">
                  <h2 className="text-sm font-semibold">
                    {quizLabels.studentInstructions}
                  </h2>
                  <div className="overflow-hidden rounded-lg border [&>*]:border-t-0 [&>*>div]:p-3">
                    <AssignmentPrompt assignment={assignment} hideTitle />
                  </div>
                </div>
              )}
              {!submittedAttempt && (
                <ul className="grid list-disc gap-1 pl-5 text-sm text-muted-foreground marker:text-primary/60">
                  <li>{quizLabels.introAutoSave}</li>
                  {run?.settings.minutes ? (
                    <li>{quizLabels.introTimer}</li>
                  ) : null}
                  {run?.settings.trackTabSwitches ? (
                    <li>{quizLabels.tabNotice}</li>
                  ) : null}
                  {wantsFullscreen ? <li>{quizLabels.fullscreen}</li> : null}
                </ul>
              )}
              {actionArea}
            </div>
            <AssignmentScoring assignment={assignment} />
          </div>
        )
      ) : (
        <>
          <AssignmentScoring assignment={assignment} />
          <div
            className={`grid min-w-0 items-start gap-4 ${draft ? "" : "lg:grid-cols-2"}`}
          >
            <AssignmentPrompt assignment={assignment} />
            <div className="grid min-w-0 gap-4">
              {draft ? (
                editor
              ) : (
                <DataPanel
                  title={
                    submittedAttempt
                      ? t("m05SubmissionsSuccess")
                      : t("m05SubmissionsTitle")
                  }
                >
                  <div className="grid gap-3 p-4">
                    {submittedAttempt && (
                      <div
                        className="flex items-center gap-3 text-sm text-muted-foreground outline-none"
                        data-mascot-area=""
                        ref={celebration}
                        tabIndex={-1}
                      >
                        <Mascot state="celebrate" size="md" />
                        <p>
                          {t("m05SubmissionsSentAt", {
                            time: formatDateTime(
                              submittedAttempt.submittedAt,
                              locale,
                              timeZone,
                            ),
                          })}
                        </p>
                      </div>
                    )}
                    {actionArea}
                  </div>
                </DataPanel>
              )}
            </div>
          </div>
        </>
      )}
      {!draft && submittedAttempt && (
        <div className="mt-4 grid gap-4">
          <AssignmentResults
            assignmentId={assignment.assignmentId}
            membershipId={assignment.membershipId}
          />
          <SubmissionHistory assignment={assignment} timeZone={timeZone} />
        </div>
      )}
    </section>
  );
}
