"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Check, Circle, CircleAlert, LoaderCircle, Minus } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@qllh/ui/components/button";
import { Textarea } from "@qllh/ui/components/textarea";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
} from "@qllh/ui/components/alert-dialog";
import { cn } from "@qllh/ui/lib/utils";
import { MARKS, MARK_STYLE, type Mark } from "@/features/m03/attendance/status";
import { useErrorText } from "@/lib/api-client";
import { SectionFailure, SectionLoading } from "./teaching-section-state";
import { FINISH_STEPS, finishBlock } from "./finish-lesson-logic";
import type { useFinishLesson } from "./use-finish-lesson";

const stepLabel = {
  flush: "teachFinishFlush",
  attendance: "teachSaveAttendance",
  feedback: "teachFinishFeedback",
  complete: "teachFinishMarkDone",
} as const;

const stepView = {
  waiting: { icon: Circle, label: "teachFinishWaiting" },
  running: { icon: LoaderCircle, label: "teachFinishRunning" },
  done: { icon: Check, label: "teachFinishStepDone" },
  skipped: { icon: Minus, label: "teachFinishSkipped" },
  error: { icon: CircleAlert, label: "teachFinishError" },
} as const;

const failureLabel = {
  FINISH_FLUSH_FAILED: "teachFinishFlushFailed",
  FINISH_ATTENDANCE_FAILED: "teachFinishAttendanceFailed",
  FINISH_ATTENDANCE_CONFLICT: "teachFinishAttendanceConflict",
  FINISH_FEEDBACK_CONFLICT: "teachFinishFeedbackConflict",
  FINISH_LESSON_CHANGED: "teachFinishLessonChanged",
  FINISH_NOT_AVAILABLE: "teachFinishNotAvailable",
  EARLY_NEEDS_REASON: "teachFinishReasonRequired",
} as const;

const suggestions = [
  "teachFinishReasonContent",
  "teachFinishReasonSchedule",
  "teachFinishReasonTechnical",
] as const;

type Props = {
  finish: ReturnType<typeof useFinishLesson>;
  eligible: number;
  counts: Record<Mark, number> | null;
  feedback: { ids: string[]; missing: number } | null;
  online: boolean;
  recordsError?: string;
  retryRecords: () => unknown;
  finalFocus: () => HTMLElement | null;
};

export function FinishLessonDialog(props: Props) {
  const t = useTranslations();
  return (
    <AlertDialog
      open={props.finish.open}
      onOpenChange={(open, event) => {
        if (!props.finish.changeOpen(open)) event.cancel();
      }}
    >
      <AlertDialogContent
        finalFocus={props.finalFocus}
        className="flex max-h-[calc(100dvh-2rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] w-[calc(100%-2rem)] min-w-0 flex-col gap-0 overflow-hidden p-0 data-[size=default]:max-w-none data-[size=default]:sm:max-w-lg motion-reduce:animate-none"
      >
        <div className="shrink-0 space-y-1 border-b px-4 py-3 sm:px-5">
          <AlertDialogTitle>{t("teachFinish")}</AlertDialogTitle>
          <AlertDialogDescription className="text-pretty">
            {t("teachFinishDescription")}
          </AlertDialogDescription>
        </div>
        {props.finish.open ? <FinishForm {...props} /> : null}
      </AlertDialogContent>
    </AlertDialog>
  );
}

function FinishForm({
  finish,
  eligible,
  counts,
  feedback,
  online,
  recordsError,
  retryRecords,
}: Props) {
  const t = useTranslations();
  const errorText = useErrorText();
  const id = useId();
  const [reason, setReason] = useState("");
  const [choice, setChoice] = useState<boolean | null>(null);
  const sendCount = eligible ? (feedback?.ids.length ?? 0) : 0;
  const send = choice ?? sendCount > 0;
  const block = finishBlock({ ...finish, reason });
  const conflict = block && block !== "EARLY_NEEDS_REASON" ? block : null;
  const failed = FINISH_STEPS.find(
    (step) => finish.progress[step]?.status === "error",
  );
  const failure = useRef<HTMLParagraphElement>(null);
  const reasonInput = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (failed) failure.current?.scrollIntoView({ block: "nearest" });
  }, [failed]);
  const translateFailure = (code: string) =>
    Object.hasOwn(failureLabel, code)
      ? t(failureLabel[code as keyof typeof failureLabel])
      : errorText(code);
  const ready = Boolean(feedback);

  return (
    <form
      className="flex min-h-0 flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        if (ready)
          void finish.submit(reason, send ? (feedback?.ids ?? []) : []);
      }}
    >
      <div className="min-h-0 space-y-4 overflow-y-auto overscroll-contain px-4 py-3 sm:px-5">
        {!ready && !failed ? (
          recordsError ? (
            <SectionFailure code={recordsError} retry={retryRecords} />
          ) : (
            <SectionLoading />
          )
        ) : null}
        {feedback ? (
          <>
            <div className="space-y-1.5">
              <p className="text-sm font-medium">
                {t(
                  !eligible
                    ? "teachFinishNoStudents"
                    : counts
                      ? "teachFinishSaveCounts"
                      : "teachAttendanceSaved",
                )}
              </p>
              {counts ? (
                <ul className="flex flex-wrap gap-1.5">
                  {MARKS.map((mark) => {
                    const style = MARK_STYLE[mark];
                    return (
                      <li
                        key={mark}
                        className={cn(
                          "flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs tabular-nums",
                          style.color,
                        )}
                      >
                        <style.icon aria-hidden className="size-3" />
                        {t(style.short)} {counts[mark]}
                      </li>
                    );
                  })}
                </ul>
              ) : null}
            </div>
            {eligible ? (
              <div>
                <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="size-4 shrink-0 accent-primary"
                    checked={send && sendCount > 0}
                    disabled={!sendCount || finish.running}
                    onChange={(event) => setChoice(event.target.checked)}
                  />
                  {t("teachFinishSendFeedback", { count: sendCount })}
                </label>
                {feedback.missing ? (
                  <p className="text-sm text-muted-foreground">
                    {t("teachFinishMissingFeedback", {
                      count: feedback.missing,
                    })}
                  </p>
                ) : null}
              </div>
            ) : null}
            {counts || (send && sendCount > 0) ? (
              <p className="text-sm text-muted-foreground">
                {t("teachFinishNotify")}
              </p>
            ) : null}
          </>
        ) : null}
        {finish.early ? (
          <div className="grid gap-2">
            <label htmlFor={id} className="text-sm font-medium">
              {t("teachFinishEarlyReason")}
            </label>
            <Textarea
              id={id}
              ref={reasonInput}
              value={reason}
              required
              maxLength={500}
              disabled={finish.running}
              rows={2}
              onChange={(event) => setReason(event.target.value)}
            />
            <div className="flex flex-wrap gap-1.5">
              {suggestions.map((key) => (
                <Button
                  key={key}
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-auto min-h-11 max-w-full whitespace-normal"
                  disabled={finish.running}
                  onClick={() => {
                    setReason(t(key));
                    reasonInput.current?.focus();
                  }}
                >
                  {t(key)}
                </Button>
              ))}
            </div>
          </div>
        ) : null}
        {conflict ? (
          <p role="alert" className="text-sm text-destructive">
            {translateFailure(conflict)}
          </p>
        ) : null}
        {!online ? (
          <p role="status" className="text-sm text-muted-foreground">
            {t("teachOffline")}
          </p>
        ) : null}
        {finish.running || Object.keys(finish.progress).length ? (
          <ol className="divide-y border-y" aria-live="polite">
            {FINISH_STEPS.map((step) => {
              const state = finish.progress[step];
              const status = state?.status ?? "waiting";
              const { icon: Icon, label } = stepView[status];
              return (
                <li key={step} className="space-y-1 py-2 text-sm">
                  <div className="flex items-start gap-2">
                    <Icon
                      aria-hidden
                      className={cn(
                        "mt-0.5 size-4 shrink-0",
                        status === "running" && "motion-safe:animate-spin",
                        status === "done" && "text-primary",
                        status === "error" && "text-destructive",
                      )}
                    />
                    <span className="min-w-0 flex-1 font-medium">
                      {t(stepLabel[step])}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {t(label)}
                    </span>
                  </div>
                  {state?.status === "error" ? (
                    <p
                      ref={failure}
                      role="alert"
                      className="pl-6 text-destructive"
                    >
                      {translateFailure(state.code)}
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ol>
        ) : null}
      </div>
      <AlertDialogFooter className="m-0 shrink-0 flex-row justify-end px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5">
        <AlertDialogCancel className="min-h-11" disabled={finish.running}>
          {t("modalClose")}
        </AlertDialogCancel>
        <AlertDialogAction
          type="submit"
          className="h-auto min-h-11 min-w-0 whitespace-normal"
          disabled={!ready || !!block || !online || finish.running}
        >
          {finish.running
            ? t("teachFinishRunning")
            : t(failed ? "retry" : "teachFinish")}
        </AlertDialogAction>
      </AlertDialogFooter>
    </form>
  );
}
