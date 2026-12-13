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
  const shouldAutoOpen =
    !run &&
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

  return (
    <section
      data-m05-taking={draft ? "" : undefined}
      data-m05-fullscreen={wantsFullscreen ? "" : undefined}
    >
      <PageHeader
        title={<span className="wrap-anywhere">{assignment.title}</span>}
        className="mb-2!"
      />
      <div className="mb-5 grid gap-2">
        <p className="text-sm text-muted-foreground wrap-anywhere">
          {assignment.className}
        </p>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm text-muted-foreground">
          <AssignmentStatus label={badgeLabel} />
          {run?.settings.attempts != null && (
            <span className="rounded-full border px-2 py-1">
              {quizLabels.remainingAttempts}{" "}
              {Math.max(0, run.settings.attempts - run.submitted)}/
              {run.settings.attempts}
            </span>
          )}
          {run?.settings.minutes && !draft ? (
            <span className="rounded-full border px-2 py-1">
              {quizLabels.timeLimit} {run.settings.minutes}
            </span>
          ) : null}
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
      </div>
      <AssignmentScoring assignment={assignment} />
      {wantsFullscreen && draft && !expired && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-md border bg-card p-2 text-sm">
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
            <p
              role="status"
              className="basis-full text-xs text-muted-foreground"
            >
              {quizLabels.fullscreenUnavailable}
            </p>
          )}
        </div>
      )}
      {run?.settings.trackTabSwitches && !draft && !current && (
        <p className="mb-3 text-sm text-muted-foreground">
          {quizLabels.tabNotice}
        </p>
      )}
      {assignment.resubmitReason ? (
        <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-600/60 dark:bg-amber-400/10 dark:text-amber-100">
          <p className="font-semibold">{t("m05SubmissionsResubmitReason")}</p>
          <p className="mt-1 wrap-anywhere whitespace-pre-wrap">
            {assignment.resubmitReason}
          </p>
        </div>
      ) : null}
      <div
        className={`grid min-w-0 items-start gap-4 ${draft ? "" : "lg:grid-cols-2"}`}
      >
        {draft &&
        assignment.quizzes &&
        Object.keys(assignment.quizzes).length > 0 ? (
          <details className="rounded-md border bg-card">
            <summary className="cursor-pointer px-4 py-2.5 text-sm font-medium">
              {t("m05SubmissionsPrompt")}
            </summary>
            <AssignmentPrompt assignment={assignment} hideTitle />
          </details>
        ) : (
          <AssignmentPrompt assignment={assignment} />
        )}
        <div className="grid min-w-0 gap-4">
          {draft ? (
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
          ) : (
            <DataPanel
              title={
                submittedAttempt
                  ? t("m05SubmissionsSuccess")
                  : t("m05SubmissionsTitle")
              }
            >
              <div
                className="grid gap-3 p-4"
                ref={submittedAttempt ? celebration : undefined}
                tabIndex={submittedAttempt ? -1 : undefined}
              >
                {submittedAttempt && (
                  <div
                    className="flex items-center gap-3 text-sm text-muted-foreground"
                    data-mascot-area=""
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
                {!decision.allowed ? (
                  <p className="text-sm text-muted-foreground">
                    {decision.reason === "QUIZ_ATTEMPT_LIMIT"
                      ? `${quizLabels.remainingAttempts} 0`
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
                ) : opening ||
                  syncingSubmission ||
                  (shouldAutoOpen && !openError) ? (
                  <p role="status" className="text-sm text-muted-foreground">
                    {t("loading")}
                  </p>
                ) : (
                  <Button
                    className="min-h-11 w-full"
                    type="button"
                    onClick={() => {
                      enterFullscreen();
                      void open();
                    }}
                  >
                    {openError
                      ? t("retry")
                      : assignment.deadlineState.openResubmit ||
                          decision.replaces
                        ? t(action)
                        : run
                          ? submittedAttempt
                            ? quizLabels.retryAttempt
                            : quizLabels.startAttempt
                          : t(action)}
                  </Button>
                )}
                {openError ? (
                  <p role="alert" className="text-sm text-destructive">
                    {errorText(openError)}
                  </p>
                ) : null}
              </div>
            </DataPanel>
          )}
        </div>
      </div>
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
