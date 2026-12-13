"use client";

import {
  useCallback,
  useEffect,
  useEffectEvent,
  useId,
  useRef,
  useState,
} from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link2, Mic, Send, X } from "lucide-react";
import {
  M04_LIMITS,
  compatibleQuizAnswers,
  quizQuestionOrder,
  quizUnanswered,
  type QuizAnswers,
  m05LinkSchema,
  type M05Link,
  type SubmitDecision,
} from "@qllh/domain";
import { Button } from "@qllh/ui/components/button";
import { Input } from "@qllh/ui/components/input";
import { Textarea } from "@qllh/ui/components/textarea";
import { cn } from "@qllh/ui/lib/utils";
import { AutosaveConflictNotice } from "@/components/autosave-conflict-notice";
import { FileUploader } from "@/features/m04/shared/file-uploader";
import { useUploads } from "@/features/m04/shared/upload-tray";
import { ActionDialog } from "@/features/portals/shared/action-dialog";
import { DataPanel } from "@/features/portals/shared/data-panel";
import { useLiveRefresh } from "@/features/realtime/use-live-refresh";
import {
  useErrorText,
  useIdempotencyKey,
  type ApiResult,
} from "@/lib/api-client";
import { useVersionedAutosave } from "@/lib/autosave/use-versioned-autosave";
import { formatBytes, formatDateTime } from "@/lib/format";
import { useOnline } from "@/lib/use-online";
import { pickRecordingFormat } from "../shared/recording";
import { orderQuiz } from "../quiz/quiz-order";
import { QuizPlayer } from "../quiz/quiz-player";
import { useQuizLabels } from "../quiz/labels";
import { memberFileHref } from "../shared/links";
import { RecordingDialog } from "./recording-dialog";
import { SubmissionLink } from "./submission-content";
import { SubmissionFiles } from "./submission-files";
import { draftSaveText, isCheckingFile, submitBlock } from "./submission-view";
import {
  cancelDraftUpload,
  loadAssignment,
  submitAssignment,
  writeDraft,
  type StudentAssignment,
  type StudentAttempt,
  type SubmitReceipt,
} from "./submissions-api";

type DraftValue = {
  text: string;
  links: M05Link[];
  quizAnswers?: QuizAnswers;
  revisionId?: string;
};

function textValue(
  attempt: StudentAttempt,
  assignment: StudentAssignment,
): DraftValue {
  return {
    text: attempt.text,
    links: attempt.links,
    ...(assignment.quizzes && Object.keys(assignment.quizzes).length
      ? {
          quizAnswers: assignment.quizAnswers?.[attempt.attemptId] ?? {},
          revisionId: attempt.revisionId,
        }
      : {}),
  };
}

function hourMinute(value: string | Date, locale: string, timeZone: string) {
  return new Intl.DateTimeFormat(locale, {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone,
  }).format(new Date(value));
}

export function MemberDraftEditor({
  assignment,
  draft,
  decision,
  now,
  timeZone,
  refresh,
  onSubmitted,
  paused = false,
}: {
  assignment: StudentAssignment;
  draft: StudentAttempt;
  decision: SubmitDecision;
  now: Date;
  timeZone: string;
  refresh: () => Promise<ApiResult<StudentAssignment>>;
  onSubmitted: (receipt: SubmitReceipt, draft: StudentAttempt) => void;
  paused?: boolean;
}) {
  const t = useTranslations();
  const quizLabels = useQuizLabels();
  const locale = useLocale();
  const id = useId();
  const errorText = useErrorText();
  const uploads = useUploads();
  const idempotency = useIdempotencyKey();
  const [savedAt, setSavedAt] = useState(draft.updatedAt);
  const [record, setRecord] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [link, setLink] = useState("");
  const [linkError, setLinkError] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [changeError, setChangeError] = useState<string>();
  const [removing, setRemoving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const submissionInFlight = useRef(false);
  const timeoutHeading = useRef<HTMLHeadingElement>(null);
  const [canRecord] = useState(() =>
    Boolean(pickRecordingFormat() && navigator.mediaDevices?.getUserMedia),
  );
  const [saveFailure, setSaveFailure] = useState<string>();
  const online = useOnline();
  const { membershipId, assignmentId, limits, allowedForms } = assignment;
  const context = { membershipId, assignmentId };
  const attemptId = draft.attemptId;
  const revision = assignment.revisions.find((item) => item.isCurrent);
  const originalQuiz = revision
    ? assignment.quizzes?.[revision.revisionId]
    : undefined;
  const quiz = originalQuiz
    ? orderQuiz(
        {
          ...originalQuiz,
          assessment: assignment.quizRun?.settings ?? originalQuiz.assessment,
        },
        attemptId,
      )
    : undefined;
  const trackTabs = assignment.quizRun?.settings.trackTabSwitches;
  useEffect(() => {
    if (!trackTabs) return;
    const hidden = () => {
      if (document.visibilityState === "hidden")
        void writeDraft(assignmentId, {
          action: "tabHidden",
          membershipId,
          attemptId,
        });
    };
    document.addEventListener("visibilitychange", hidden);
    return () => document.removeEventListener("visibilitychange", hidden);
  }, [trackTabs, assignmentId, membershipId, attemptId]);
  const seconds = assignment.quizRun?.expiresAt
    ? Math.max(
        0,
        Math.ceil(
          (new Date(assignment.quizRun.expiresAt).getTime() - now.getTime()) /
            1000,
        ),
      )
    : null;
  const expired = seconds === 0;
  const resolveMedia = (versionId: string) => {
    const asset = revision?.attachments.find(
      (file) => file.versionId === versionId && file.ready,
    )?.assetId;
    return asset ? memberFileHref(membershipId, asset) : undefined;
  };
  const save = useCallback(
    async (value: DraftValue, expectedVersion: number) => {
      const result = await writeDraft<{
        version: number;
        savedAt: string;
      }>(assignmentId, {
        action: "save",
        membershipId,
        attemptId,
        expectedVersion,
        ...value,
      });
      setSaveFailure(result.ok ? undefined : result.code);
      if (result.ok) setSavedAt(result.data.savedAt);
      return result;
    },
    [assignmentId, attemptId, membershipId],
  );
  const autosave = useVersionedAutosave({
    initial: textValue(draft, assignment),
    version: draft.version,
    save,
    staleCode: "SUBMISSION_DRAFT_STALE",
    backupKey: `m05-submission:${membershipId}:${attemptId}`,
    remote: { value: textValue(draft, assignment), version: draft.version },
    fetchLatest: async () => {
      const result = await loadAssignment(assignmentId);
      const latest = result.ok
        ? result.data.attempts.find(
            (item) => item.attemptId === attemptId && item.state === "DRAFT",
          )
        : null;
      return latest && result.ok
        ? { value: textValue(latest, result.data), version: latest.version }
        : null;
    },
  });
  useLiveRefresh(["assignments", "grading"], refresh, {
    enabled:
      !autosave.saving && !autosave.conflict && autosave.status !== "error",
  });

  const checking = draft.files.some((file) => isCheckingFile(file.status));
  const wasUploading = uploads.busy || checking;
  useEffect(() => {
    if (!wasUploading) return;
    const timer = setInterval(() => void refresh(), 2_000);
    return () => clearInterval(timer);
  }, [refresh, wasUploading]);

  async function removeFile(assetId: string) {
    setRemoving(true);
    setChangeError(undefined);
    const pending =
      draft.files.find((file) => file.assetId === assetId)?.status ===
      "PENDING";
    const result = pending
      ? await cancelDraftUpload(assetId)
      : await writeDraft(assignmentId, {
          action: "detach",
          membershipId,
          attemptId,
          assetId,
        });
    if (!result.ok) setChangeError(errorText(result.code));
    await refresh();
    setRemoving(false);
  }

  function addLink() {
    const parsed = m05LinkSchema.safeParse({ url: link });
    if (!parsed.success) {
      setLinkError(true);
      return;
    }
    autosave.update({
      ...autosave.value,
      links: [...autosave.value.links, parsed.data],
    });
    setLink("");
    setLinkError(false);
    setLinkOpen(false);
  }

  const { text, links } = autosave.value;
  const reviewed = !quiz || autosave.value.revisionId === revision?.revisionId;
  const answers = quiz
    ? compatibleQuizAnswers(quiz, autosave.value.quizAnswers ?? {})
    : {};
  const orderedQuestions = quiz ? quizQuestionOrder(quiz) : [];
  const incomplete = orderedQuestions.flatMap((q, index) => {
    const missing = quizUnanswered(q, answers[q.id]);
    return missing.length
      ? [
          `${index + 1}${
            q.slots.length
              ? " (" +
                quizLabels.slots.toLowerCase() +
                " " +
                q.slots
                  .filter((slot) => missing.includes(slot.id))
                  .map(({ label }) => label)
                  .join(", ") +
                ")"
              : ""
          }`,
        ]
      : [];
  });
  const quizStarted = orderedQuestions.some(
    (q) => quizUnanswered(q, answers[q.id]).length < (q.slots.length || 1),
  );
  const ready = draft.files.filter(
    (file) => file.status === "READY" || isCheckingFile(file.status),
  );
  const size = ready.reduce((total, file) => total + (file.bytes ?? 0), 0);
  const attachmentsFull =
    ready.length >= limits.files || size >= limits.totalBytes;
  const fieldsDisabled = paused || expired || !decision.allowed || confirmOpen;
  const label = decision.replaces
    ? "m05SubmissionsReplace"
    : assignment.resubmitReason
      ? "m05SubmissionsSendAgain"
      : "m05SubmissionsSubmit";
  const block = submitBlock({
    decision,
    uploading: uploads.busy,
    files: draft.files,
    hasContent: Boolean(
      quizStarted || text.trim() || links.length || draft.files.length,
    ),
    saveStatus: autosave.status,
  });
  const policyText = (reason: string) => {
    const key = `m05SubmitBlocked_${reason}` as const;
    return t.has(key) ? t(key) : errorText("SUBMISSION_CLOSED");
  };
  const blockedText = !online
    ? t("m05SubmissionsOffline")
    : block?.kind === "policy"
      ? policyText(block.reason)
      : block?.kind === "upload"
        ? t("m05SubmissionsWaitingFiles", { count: block.count })
        : block
          ? t(
              {
                files: "m05SubmissionsFixFiles",
                empty: "m05SubmissionsEmptyWork",
                save: "m05SubmissionsFixDraft",
                conflict: "m05SubmissionsFixConflict",
              }[block.kind] as "m05SubmissionsEmptyWork",
            )
          : null;

  async function submit() {
    if (
      submissionInFlight.current ||
      !reviewed ||
      !decision.allowed ||
      (!expired && (paused || block))
    )
      return { ok: false, code: "HANDLED" } as const;
    submissionInFlight.current = true;
    setSubmitting(true);
    setChangeError(undefined);
    try {
      if (!expired && !(await autosave.flush()))
        return { ok: false, code: "HANDLED" } as const;
      const body = {
        membershipId,
        attemptId,
        expectedVersion: expired
          ? Math.max(draft.version, autosave.version())
          : autosave.version(),
        ...(quiz ? { revisionId: revision?.revisionId } : {}),
      };
      const result = await submitAssignment(
        assignmentId,
        body,
        idempotency.keyFor(body),
      );
      if (result.ok) {
        idempotency.reset();
        onSubmitted(result.data, { ...draft, ...autosave.value });
      } else {
        const reason = result.details?.reason;
        setChangeError(
          typeof reason === "string"
            ? policyText(reason)
            : errorText(result.code),
        );
        setConfirmOpen(false);
      }
      if (result.ok || !["NETWORK_ERROR", "HTTP_500"].includes(result.code))
        await refresh();
      return result.ok ? result : ({ ok: false, code: "HANDLED" } as const);
    } finally {
      submissionInFlight.current = false;
      setSubmitting(false);
    }
  }

  const autoSubmit = useEffectEvent(() => {
    void submit();
  });
  const attemptedExpiry = useRef(false);
  useEffect(() => {
    if (
      !expired ||
      !online ||
      !decision.allowed ||
      !reviewed ||
      submitting ||
      attemptedExpiry.current
    )
      return;
    attemptedExpiry.current = true;
    autoSubmit();
  }, [expired, online, decision.allowed, reviewed, submitting]);

  useEffect(() => {
    if (expired) timeoutHeading.current?.focus();
  }, [expired]);

  const saveText = t(
    draftSaveText({
      status: autosave.status,
      reachable: online && saveFailure !== "NETWORK_ERROR",
      unprotected: autosave.unprotected,
    }),
    { time: hourMinute(savedAt, locale, timeZone) },
  );
  const lastReplacement =
    decision.replaces &&
    assignment.deadlineState.replacementCount + 1 >=
      assignment.deadlineState.maxReplacements;

  if (expired) {
    return (
      <DataPanel>
        <div className="grid gap-3 p-4 sm:p-5">
          <h2
            ref={timeoutHeading}
            tabIndex={-1}
            className="text-lg font-semibold outline-none"
          >
            {quizLabels.timeExpiredTitle}
          </h2>
          <p role="status" className="text-sm text-muted-foreground">
            {submitting
              ? quizLabels.timeExpiredSubmitting
              : !online
                ? t("m05SubmissionsOffline")
                : !decision.allowed
                  ? policyText(decision.reason)
                  : !reviewed
                    ? quizLabels.revised
                    : quizLabels.timeFinished}
          </p>
          {changeError && (
            <p role="alert" className="text-sm text-destructive">
              {changeError}
            </p>
          )}
          {decision.allowed && reviewed && (
            <Button
              type="button"
              className="min-h-11 justify-self-start"
              disabled={!online || submitting}
              onClick={() => void submit()}
            >
              {quizLabels.submitSavedWork}
            </Button>
          )}
        </div>
      </DataPanel>
    );
  }

  const timer =
    seconds === null ? null : (
      <span className="flex items-center gap-2 rounded-md bg-muted px-2 py-0.5 text-sm">
        <span>{quizLabels.remainingTime}</span>
        <strong className="shrink-0 font-mono tabular-nums">
          {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
        </strong>
      </span>
    );

  return (
    <div className="grid min-w-0 gap-3">
      {!quiz && timer}
      <DataPanel
        className={
          quiz
            ? "overflow-visible rounded-none border-0 bg-transparent shadow-none"
            : undefined
        }
        title={
          quiz ? undefined : (
            <label htmlFor={allowedForms.includes("TEXT") ? id : undefined}>
              {t("m05SubmissionsTitle")}
            </label>
          )
        }
      >
        <div
          className={cn("grid min-w-0 gap-4", !quiz && "p-4")}
          onBlur={autosave.onBlur}
        >
          {quiz && (
            <>
              {!reviewed && (
                <div className="grid gap-2 rounded-md border bg-muted p-2 text-sm">
                  <p>{quizLabels.revised}</p>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={fieldsDisabled}
                    onClick={() => {
                      autosave.update({
                        ...autosave.value,
                        quizAnswers: answers,
                        revisionId: revision?.revisionId,
                      });
                      void autosave.flush();
                    }}
                  >
                    {quizLabels.reviewRevision}
                  </Button>
                </div>
              )}
              <QuizPlayer
                quiz={quiz}
                pinProgress
                progressAside={timer}
                progressFooter={
                  <div className="hidden gap-2 border-t pt-3 lg:grid">
                    <Button
                      type="button"
                      className="min-h-11 w-full"
                      disabled={
                        !reviewed ||
                        Boolean(block) ||
                        removing ||
                        !online ||
                        submitting
                      }
                      aria-describedby={
                        blockedText ? `${id}-blocked` : undefined
                      }
                      onClick={() => {
                        setChangeError(undefined);
                        setConfirmOpen(true);
                      }}
                    >
                      <Send aria-hidden />
                      {t(label)}
                    </Button>
                    <p className="text-xs text-muted-foreground">
                      {blockedText ?? saveText}
                    </p>
                  </div>
                }
                answers={answers}
                resolveMedia={resolveMedia}
                disabled={fieldsDisabled || !reviewed}
                onChange={(quizAnswers) =>
                  autosave.update({
                    ...autosave.value,
                    quizAnswers,
                    revisionId: revision?.revisionId,
                  })
                }
              />
            </>
          )}
          {(!quiz ||
            allowedForms.length > 0 ||
            text ||
            links.length ||
            draft.files.length > 0) && (
            <div
              className={cn(
                "grid gap-3",
                quiz && "mt-1 rounded-lg border bg-muted/25 p-3",
              )}
            >
              {quiz && (
                <h3 className="text-sm font-semibold">
                  {quizLabels.supplemental}
                </h3>
              )}
              {allowedForms.includes("TEXT") || text ? (
                <div className="grid gap-1.5">
                  {quiz && (
                    <label htmlFor={id} className="text-sm font-medium">
                      {quizLabels.supplementalText}
                    </label>
                  )}
                  <Textarea
                    id={id}
                    className={cn(
                      "resize-y [field-sizing:content] text-base!",
                      quiz ? "min-h-24" : "min-h-40",
                    )}
                    rows={quiz ? 3 : 6}
                    placeholder={
                      quiz
                        ? quizLabels.supplementalTextPlaceholder
                        : t("m05SubmissionsHelping")
                    }
                    value={text}
                    disabled={fieldsDisabled}
                    maxLength={Math.max(limits.chars, text.length)}
                    onChange={(event) =>
                      autosave.update({
                        ...autosave.value,
                        text: event.target.value,
                      })
                    }
                  />
                  <p className="text-right text-xs text-muted-foreground">
                    {t("m05SubmissionsCharCount", {
                      count: text.length,
                      max: limits.chars,
                    })}
                  </p>
                </div>
              ) : null}
              <div className="flex flex-wrap items-center gap-x-1 gap-y-1 sm:gap-x-2">
                {allowedForms.includes("FILE") ? (
                  <>
                    <FileUploader
                      purpose="SUBMISSION_FILE"
                      context={context}
                      variant="compact"
                      className="[&_button]:border [&_button]:border-border [&_button]:bg-background [&_button]:gap-1 [&_button]:px-2 [&_button]:text-xs [&_button]:text-foreground sm:[&_button]:text-sm"
                      disabled={fieldsDisabled || attachmentsFull}
                      label={t("m05SubmissionsAddFile")}
                      onReady={() => void refresh()}
                    />
                    {canRecord ? (
                      <Button
                        type="button"
                        variant="outline"
                        className="min-h-11 gap-1 px-2 text-xs sm:text-sm"
                        onClick={() => setRecord(true)}
                        disabled={fieldsDisabled || attachmentsFull}
                      >
                        <Mic aria-hidden />
                        {t("m05SubmissionsRecord")}
                      </Button>
                    ) : null}
                  </>
                ) : null}
                {allowedForms.includes("LINK") &&
                links.length < limits.links ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11 gap-1 px-2 text-xs sm:text-sm"
                    disabled={fieldsDisabled}
                    onClick={() => setLinkOpen(!linkOpen)}
                    aria-expanded={linkOpen}
                  >
                    <Link2 aria-hidden />
                    {t("m05SubmissionsAddLink")}
                  </Button>
                ) : null}
              </div>
              {allowedForms.includes("FILE") ? (
                <div className="grid gap-1 text-xs text-muted-foreground">
                  <p>
                    {t("m05SubmissionsFileCounts", {
                      count: ready.length,
                      max: limits.files,
                      size: formatBytes(size, locale),
                      total: formatBytes(limits.totalBytes, locale),
                    })}
                  </p>
                  {!canRecord ? (
                    <p>{t("m05SubmissionsRecordUnavailable")}</p>
                  ) : null}
                  {attachmentsFull ? (
                    <p>{t("m05SubmissionsFilesFull")}</p>
                  ) : null}
                </div>
              ) : null}
              {linkOpen ? (
                <div className="grid min-w-0 gap-1.5">
                  <label htmlFor={`${id}-link`} className="text-sm font-medium">
                    {t("m05SubmissionsLinkAddress")}
                  </label>
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <Input
                      id={`${id}-link`}
                      type="url"
                      inputMode="url"
                      autoFocus
                      maxLength={M04_LIMITS.externalUrlMax}
                      placeholder="https://"
                      value={link}
                      disabled={fieldsDisabled}
                      aria-invalid={linkError}
                      aria-describedby={
                        linkError ? `${id}-link-error` : undefined
                      }
                      className="min-h-11 min-w-0 flex-1 text-base!"
                      onChange={(event) => {
                        setLink(event.target.value);
                        setLinkError(false);
                      }}
                      onKeyDown={(event) => {
                        if (
                          event.key === "Enter" &&
                          !event.nativeEvent.isComposing
                        ) {
                          event.preventDefault();
                          addLink();
                        }
                      }}
                    />
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={fieldsDisabled || !link.trim()}
                      onClick={addLink}
                      className="min-h-11"
                    >
                      {t("m05SubmissionsAddLink")}
                    </Button>
                  </div>
                  {linkError ? (
                    <p
                      id={`${id}-link-error`}
                      role="alert"
                      className="text-sm text-destructive"
                    >
                      {t("m05SubmissionsLinkInvalid")}
                    </p>
                  ) : null}
                </div>
              ) : null}
              {links.length ? (
                <ul className="grid divide-y">
                  {links.map((item, index) => (
                    <li
                      key={index}
                      className="flex min-w-0 items-center justify-between gap-1"
                    >
                      <SubmissionLink link={item} />
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="size-11 shrink-0"
                        disabled={fieldsDisabled}
                        aria-label={t("m05SubmissionsRemoveLink", {
                          name: item.url,
                        })}
                        onClick={() =>
                          autosave.update({
                            ...autosave.value,
                            links: links.filter((_, i) => i !== index),
                          })
                        }
                      >
                        <X aria-hidden />
                      </Button>
                    </li>
                  ))}
                </ul>
              ) : null}
              <SubmissionFiles
                files={draft.files}
                membershipId={membershipId}
                disabled={fieldsDisabled || removing}
                onRemove={removeFile}
              />
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-x-3">
            <p role="status" className="text-xs text-muted-foreground">
              {saveText} · {t("m05SubmissionsPrivateDraft")}
            </p>
            {autosave.status === "error" ? (
              <Button
                type="button"
                variant="ghost"
                className="min-h-11"
                disabled={!online || fieldsDisabled}
                onClick={autosave.retry}
              >
                {t("retry")}
              </Button>
            ) : null}
          </div>
          {autosave.conflict ? (
            <AutosaveConflictNotice onResolve={autosave.resolve} />
          ) : null}
        </div>
      </DataPanel>
      {changeError ? (
        <p role="alert" className="text-sm text-destructive">
          {changeError}
        </p>
      ) : null}
      <div
        className={cn(
          "fixed inset-x-0 z-10 grid gap-1.5 border-t bg-background/95 px-4 py-2 backdrop-blur md:sticky md:bottom-0 md:rounded-md md:border md:px-3",
          quiz
            ? "bottom-[env(safe-area-inset-bottom)] md:grid-cols-[minmax(0,1fr)_auto] md:items-center max-md:[body:has(button[aria-controls=m04-upload-tray-list])_&]:bottom-[calc(3.5rem+env(safe-area-inset-bottom))]"
            : "bottom-[calc(3.5rem+env(safe-area-inset-bottom))] max-md:[body:has(button[aria-controls=m04-upload-tray-list])_&]:bottom-[calc(8rem+env(safe-area-inset-bottom))]",
          !block && online && "z-[41]",
          quiz && "lg:hidden",
        )}
      >
        {blockedText ? (
          <p id={`${id}-blocked`} className="text-sm text-muted-foreground">
            {blockedText}
          </p>
        ) : null}
        <Button
          type="button"
          className={cn(
            "min-h-11 w-full rounded-md",
            quiz && "md:col-start-2 md:w-auto md:min-w-36",
          )}
          disabled={
            !reviewed || Boolean(block) || removing || !online || submitting
          }
          aria-describedby={blockedText ? `${id}-blocked` : undefined}
          onClick={() => {
            setChangeError(undefined);
            setConfirmOpen(true);
          }}
        >
          <Send aria-hidden />
          {t(label)}
        </Button>
      </div>
      {confirmOpen && !paused ? (
        <ActionDialog
          open
          onOpenChange={setConfirmOpen}
          title={t(label)}
          reason={false}
          successText={false}
          description={[
            t("m05SubmissionsConfirmTime", {
              time: hourMinute(now, locale, timeZone),
            }),
            decision.late
              ? t("m05SubmissionsConfirmLate")
              : lastReplacement
                ? t("m05SubmissionsConfirmLast")
                : assignment.dueAt
                  ? t("m05SubmissionsConfirmDue", {
                      time: formatDateTime(assignment.dueAt, locale, timeZone),
                    })
                  : t("m05SubmissionsConfirmNoDue"),
            quiz?.returnMode === "AUTO" ? quizLabels.autoHint : null,
            blockedText,
          ]
            .filter(Boolean)
            .join(" ")}
          submitLabel={t(label)}
          onSubmit={submit}
        >
          {quiz && (
            <div
              className={cn(
                "grid gap-1 rounded-lg border px-3 py-2.5 text-sm",
                incomplete.length
                  ? "border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-500/40 dark:bg-amber-400/10 dark:text-amber-100"
                  : "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-400/10 dark:text-emerald-100",
              )}
            >
              <p className="font-medium">
                {incomplete.length
                  ? `${quizLabels.unansweredCount
                      .replace("{count}", String(incomplete.length))
                      .replace("{total}", String(orderedQuestions.length))}`
                  : quizLabels.allAnswered}
              </p>
              {incomplete.length > 0 && (
                <p>
                  {quizLabels.questionNumber} {incomplete.join(", ")}.{" "}
                  {quizLabels.scoreSkippedRule}
                </p>
              )}
            </div>
          )}
        </ActionDialog>
      ) : null}
      {record && !paused ? (
        <RecordingDialog
          open
          onOpenChange={setRecord}
          onUse={async (file) => {
            const result = await uploads.upload(file, {
              purpose: "SUBMISSION_FILE",
              context,
            });
            await refresh();
            return result !== null;
          }}
        />
      ) : null}
    </div>
  );
}
