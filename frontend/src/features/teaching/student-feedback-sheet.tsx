"use client";

import { useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@qllh/ui/components/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@qllh/ui/components/alert-dialog";
import {
  confirmFeedback,
  type ConfirmedFeedback,
} from "@/features/m04/feedback/send-review";
import { StudentFeedbackEditor } from "@/features/m04/feedback/student-feedback-editor";
import type { BoardStudent } from "@/features/m04/feedback/types";
import type { useFeedbackDrafts } from "@/features/m04/feedback/use-feedback-drafts";
import type { useSendLessonFeedback } from "@/features/m04/feedback/use-send-lesson-feedback";
import { TeachingSheet } from "./teaching-sheet";
import { lessonHref } from "./links";

/** Một mục lịch sử cho lần mở Sheet; chuyển học viên giữ nguyên mục đó. */
export function useFeedbackSheet(lessonId: string) {
  const params = useSearchParams();
  const opener = useRef<HTMLButtonElement | null>(null);
  const selectedId = params.get("hv");
  const href = (id: string | null) => {
    const next = new URLSearchParams(window.location.search);
    if (id) next.set("hv", id);
    else next.delete("hv");
    return `${lessonHref(lessonId)}${next.size ? `?${next}` : ""}`;
  };
  return {
    selectedId,
    opener,
    open: (id: string, button: HTMLButtonElement) => {
      opener.current = button;
      window.history.pushState(
        { qllhTeachingFeedback: lessonId },
        "",
        href(id),
      );
    },
    step: (id: string) => {
      const fromRoster =
        window.history.state?.qllhTeachingFeedback === lessonId;
      window.history.replaceState(
        fromRoster ? { qllhTeachingFeedback: lessonId } : null,
        "",
        href(id),
      );
    },
    close: () => {
      if (window.history.state?.qllhTeachingFeedback === lessonId)
        window.history.back();
      else window.history.replaceState(null, "", href(null));
    },
  };
}

export function StudentFeedbackSheet({
  classId,
  students,
  sheet,
  drafts,
  flow,
  editable,
  canSend,
  attendanceUnsaved,
  emailEnabled,
  fallbackFocus,
}: {
  classId: string;
  students: readonly BoardStudent[];
  sheet: ReturnType<typeof useFeedbackSheet>;
  drafts: ReturnType<typeof useFeedbackDrafts>;
  flow: ReturnType<typeof useSendLessonFeedback>;
  editable: boolean;
  canSend: boolean;
  attendanceUnsaved: boolean;
  emailEnabled: boolean;
  fallbackFocus: () => HTMLElement | null;
}) {
  const t = useTranslations();
  const index = students.findIndex(
    (student) => student.membershipId === sheet.selectedId,
  );
  const selected = students[index];
  /** Nội dung chốt lúc mở hộp xác nhận: đổi sau đó thì phải xem lại. */
  const [confirmed, setConfirmed] = useState<ConfirmedFeedback | null>(null);
  const confirm = Boolean(
    selected && selected.membershipId === confirmed?.membershipId,
  );
  const sendButton = useRef<HTMLElement | null>(null);
  const heading = useRef<HTMLDivElement>(null);

  function step(next: number) {
    const student = students[next];
    if (!student || flow.sending) return;
    heading.current?.focus();
    void drafts.flush();
    setConfirmed(null);
    sheet.step(student.membershipId);
  }

  return (
    <TeachingSheet
      open={Boolean(selected)}
      onClose={() => {
        if (flow.sending) return;
        setConfirmed(null);
        void drafts.flush();
        sheet.close();
      }}
      title={t("navLessonFeedback")}
      finalFocus={() =>
        sheet.opener.current?.isConnected
          ? sheet.opener.current
          : fallbackFocus()
      }
    >
      {selected ? (
        <>
          <div
            ref={heading}
            tabIndex={-1}
            className="flex items-center justify-between gap-2 pb-2 outline-none"
          >
            <Button
              variant="outline"
              size="icon"
              className="size-11"
              disabled={index === 0 || flow.sending}
              aria-label={t("m04FbPrevStudent")}
              onClick={() => step(index - 1)}
            >
              <ChevronLeft aria-hidden />
            </Button>
            <span className="text-sm text-muted-foreground tabular-nums">
              {index + 1} / {students.length}
            </span>
            <Button
              variant="outline"
              size="icon"
              className="size-11"
              disabled={index >= students.length - 1 || flow.sending}
              aria-label={t("m04FbNextStudent")}
              onClick={() => step(index + 1)}
            >
              <ChevronRight aria-hidden />
            </Button>
          </div>
          <div onBlur={drafts.onBlur}>
            <StudentFeedbackEditor
              key={selected.membershipId}
              embedded
              classId={classId}
              student={selected}
              content={drafts.contentFor(selected)}
              editable={editable && !flow.sending}
              attendance={null}
              sendDisabled={!canSend}
              onChange={(patch) => drafts.update(selected, patch)}
              onRetry={editable ? () => drafts.retry(selected) : undefined}
              onResolve={
                editable
                  ? (choice) => drafts.resolve(selected, choice)
                  : undefined
              }
              onSend={() => {
                sendButton.current =
                  document.activeElement instanceof HTMLElement
                    ? document.activeElement
                    : null;
                setConfirmed(
                  confirmFeedback([selected], drafts.contentFor)[0]!,
                );
              }}
            />
          </div>
          <AlertDialog
            open={confirm}
            onOpenChange={(open) => {
              if (!open && !flow.sending) setConfirmed(null);
            }}
          >
            <AlertDialogContent
              finalFocus={() =>
                sendButton.current?.isConnected
                  ? sendButton.current
                  : heading.current
              }
              className="motion-reduce:animate-none [&_button]:min-h-11"
            >
              <AlertDialogHeader>
                <AlertDialogTitle>
                  {t("m04FbConfirmTitle", { count: 1 })}
                </AlertDialogTitle>
                <AlertDialogDescription>
                  {t("m04FbConfirmBody")}
                  {emailEnabled ? ` ${t("m04FbConfirmEmail")}` : ""}
                  {attendanceUnsaved ? (
                    <span className="mt-2 block">
                      {t("m04FbConfirmAttendance")}
                    </span>
                  ) : null}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel disabled={flow.sending}>
                  {t("actionCancel")}
                </AlertDialogCancel>
                <AlertDialogAction
                  disabled={flow.sending || !canSend}
                  onClick={() => {
                    if (confirmed)
                      void flow
                        .send([confirmed])
                        .finally(() => setConfirmed(null));
                  }}
                >
                  {flow.sending
                    ? t("formSaving")
                    : t(
                        attendanceUnsaved
                          ? "m04FbConfirmSaveAndSend"
                          : "m04FbConfirmSend",
                      )}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </>
      ) : null}
    </TeachingSheet>
  );
}
