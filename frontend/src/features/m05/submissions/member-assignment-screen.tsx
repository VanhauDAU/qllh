"use client";

import { useCallback, useEffect, useRef, useState } from "react";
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
import { MemberDraftEditor } from "./member-draft-editor";
import {
  AssignmentPrompt,
  SubmissionHistory,
  SubmittedWork,
} from "./submission-content";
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
  const [fullscreen, setFullscreen] = useState(false);
  const [fullscreenUnavailable, setFullscreenUnavailable] = useState(false);
  const ownedFullscreen = useRef(false);
  const wantsFullscreen = run?.settings.fullscreen ?? false;

  useEffect(() => {
    if (!wantsFullscreen) return;
    function sync() {
      setFullscreen(Boolean(document.fullscreenElement));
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
        setFullscreen(true);
      })
      .catch(() => setFullscreenUnavailable(true));
  }

  const [opening, setOpening] = useState(false);
  const [openError, setOpenError] = useState<string>();
  const [completed, setCompleted] = useState<StudentAttempt>();
  const celebration = useRef<HTMLElement>(null);
  const draft = assignment.attempts.find(
    (attempt) =>
      attempt.state === "DRAFT" && attempt.attemptId !== completed?.attemptId,
  );
  const current = assignment.attempts.find((attempt) => attempt.isCurrent);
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
    if (
      ownedFullscreen.current &&
      document.fullscreenElement === document.documentElement
    )
      void document.exitFullscreen().catch(() => {});
    setCompleted({
      ...snapshot,
      submittedAt: receipt.submittedAt,
      late: receipt.late,
      state: "SUBMITTED",
      isCurrent: true,
    });
  }

  const badgeLabel =
    completed && !current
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
    <>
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
      {wantsFullscreen && draft && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-card p-2 text-sm">
          <span>
            {fullscreen ? quizLabels.fullscreenActive : quizLabels.fullscreen}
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
        className={`grid min-w-0 items-start gap-4 ${
          assignment.quizzes && Object.keys(assignment.quizzes).length
            ? "lg:grid-cols-[minmax(15rem,0.72fr)_minmax(0,1.4fr)]"
            : "lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]"
        }`}
      >
        <AssignmentPrompt assignment={assignment} />
        <div className="grid min-w-0 gap-4">
          {completed ? (
            <section
              ref={celebration}
              tabIndex={-1}
              className="grid gap-4 rounded-xl border bg-card p-4 outline-none"
            >
              <div
                className="flex items-center gap-3 rounded-lg bg-primary/8 px-2 py-1.5 text-primary"
                data-mascot-area=""
              >
                <Mascot state="celebrate" size="md" />
                <div>
                  <h2 className="font-semibold">
                    {t("m05SubmissionsSuccess")}
                  </h2>
                  <p className="text-sm text-foreground">
                    {t("m05SubmissionsSentAt", {
                      time: formatDateTime(
                        completed.submittedAt,
                        locale,
                        timeZone,
                      ),
                    })}
                  </p>
                </div>
              </div>
              <SubmittedWork
                attempt={
                  assignment.attempts.find(
                    (attempt) => attempt.attemptId === completed.attemptId,
                  ) ?? completed
                }
                membershipId={assignment.membershipId}
                assignment={assignment}
              />
            </section>
          ) : null}
          {draft ? (
            <MemberDraftEditor
              key={draft.attemptId}
              assignment={assignment}
              draft={draft}
              decision={decision}
              now={now}
              timeZone={timeZone}
              refresh={refresh}
              onSubmitted={submitted}
            />
          ) : (
            <DataPanel title={t("m05SubmissionsTitle")}>
              <div className="grid gap-3 p-4">
                {!completed && current ? (
                  <SubmittedWork
                    attempt={current}
                    membershipId={assignment.membershipId}
                    assignment={assignment}
                  />
                ) : null}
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
                ) : opening || (shouldAutoOpen && !openError) ? (
                  <p role="status" className="text-sm text-muted-foreground">
                    {t("loading")}
                  </p>
                ) : (
                  <Button
                    className="min-h-11 w-full"
                    type="button"
                    onClick={() => {
                      setCompleted(undefined);
                      enterFullscreen();
                      void open();
                    }}
                  >
                    {openError
                      ? t("retry")
                      : run
                        ? quizLabels.startAttempt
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
      <div className={draft ? "mt-4 pb-16 md:pb-0" : "mt-4"}>
        <AssignmentResults
          assignmentId={assignment.assignmentId}
          membershipId={assignment.membershipId}
        />
        <SubmissionHistory assignment={assignment} timeZone={timeZone} />
      </div>
    </>
  );
}
