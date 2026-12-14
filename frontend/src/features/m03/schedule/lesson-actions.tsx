"use client";

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "@qllh/ui/components/sonner";
import { useApiQuery } from "@/lib/api-query";
import { apiRequest, useErrorText } from "@/lib/api-client";
import { CompleteLessonDialog } from "./complete-lesson-dialog";
import { LessonDialog, type LessonDialogMode } from "./lesson-dialog";
import { ReasonDialog, type TeacherLesson } from "./schedule-parts";

export type LessonAction =
  | "publish"
  | "copyLink"
  | "edit"
  | "complete"
  | "reopen"
  | "makeup"
  | "restore"
  | "hideFromSchedule"
  | "showOnSchedule"
  | "cancel"
  | "delete";

/** Thao tác hợp lệ cho một buổi theo trạng thái (thứ tự hiển thị). */
export function lessonActions(
  lesson: TeacherLesson,
  {
    canPublish,
    canEdit,
    canChangeVisibility,
  }: { canPublish: boolean; canEdit: boolean; canChangeVisibility: boolean },
): LessonAction[] {
  const list: LessonAction[] = [];
  if (lesson.status === "DRAFT" && canPublish) list.push("publish");
  if (lesson.meetingUrl) list.push("copyLink");
  if (canEdit) {
    if (lesson.status !== "CANCELLED") list.push("edit");
    if (lesson.status === "SCHEDULED") list.push("complete");
    if (lesson.status === "COMPLETED") list.push("reopen");
    if (lesson.status === "CANCELLED") list.push("makeup", "restore");
    if (lesson.status === "SCHEDULED") list.push("cancel");
    if (lesson.status === "DRAFT") list.push("delete");
  }
  if (canChangeVisibility && lesson.status === "CANCELLED")
    list.push(
      lesson.hiddenFromSchedule ? "showOnSchedule" : "hideFromSchedule",
    );
  return list;
}

export const DESTRUCTIVE: ReadonlySet<LessonAction> = new Set([
  "cancel",
  "delete",
]);

export function useLessonActionLabel() {
  const t = useTranslations();
  return (action: LessonAction, lesson: TeacherLesson, now: number) => {
    switch (action) {
      case "publish":
        return t("m03SchedulePublish");
      case "copyLink":
        return t("m03ScheduleCopyLink");
      case "edit":
        return t("m03ScheduleEdit");
      case "complete":
        return t(
          new Date(lesson.startsAt).getTime() <= now
            ? "m03ScheduleMarkDone"
            : "m03ScheduleMarkDoneEarly",
        );
      case "reopen":
        return t("m03ScheduleReopen");
      case "makeup":
        return t("m03ScheduleMakeup");
      case "restore":
        return t("m03ScheduleRestore");
      case "hideFromSchedule":
        return t("m03ScheduleHideLesson");
      case "showOnSchedule":
        return t("m03ScheduleShowLesson");
      case "cancel":
        return t("m03ScheduleCancel");
      case "delete":
        return t("m03ScheduleDeleteDraft");
    }
  };
}

const reasonTitle = {
  cancel: "m03ScheduleCancelLesson",
  complete: "m03ScheduleCompleteLesson",
  reopen: "m03ScheduleReopenLesson",
} as const;
const reasonHint = {
  cancel: "m03ScheduleCancelHint",
  reopen: "m03ScheduleReopenHint",
} as const;
type ReasonAction = keyof typeof reasonTitle;

/**
 * Chạy thao tác trên một buổi (dùng chung cho tab Lịch học của lớp và trang
 * Lịch dạy): thao tác nhanh gọi API ngay; thao tác cần lý do hoặc nhập liệu
 * mở hộp thoại. `dialogs` phải được render trong cây component.
 */
export function useLessonActions({
  now,
  onChanged,
  dialogFocus,
  onAttendance,
  teaching = false,
}: {
  now: number;
  onChanged: () => unknown;
  dialogFocus?: () => HTMLElement | null;
  /** Trang buổi: đưa tới phần điểm danh ngay trên trang. */
  onAttendance?: () => void;
  teaching?: boolean;
}) {
  const t = useTranslations();
  const errorText = useErrorText();
  const [lessonMode, setLessonMode] = useState<{
    classId: string;
    mode: LessonDialogMode;
  } | null>(null);
  const [reasonFor, setReasonFor] = useState<{
    action: ReasonAction;
    lesson: TeacherLesson;
  } | null>(null);

  const cancelPath =
    reasonFor?.action === "cancel"
      ? `/api/m03/lessons/${reasonFor.lesson.id}/cancel`
      : "";
  const impact = useApiQuery<{ version: number; pendingAssignments: number }>(
    cancelPath,
    { enabled: Boolean(cancelPath) },
  );
  const inProgress = useRef(false);
  const [pending, setPending] = useState(false);

  async function call(
    lesson: TeacherLesson,
    path: string,
    { method, body }: { method?: string; body?: { hidden: boolean } },
    success: string,
  ) {
    if (teaching) {
      if (inProgress.current) return false;
      inProgress.current = true;
      setPending(true);
    }
    try {
      const result = await apiRequest(`/api/m03/lessons/${lesson.id}${path}`, {
        method,
        body: { expectedVersion: lesson.version, ...body },
      });
      if (!result.ok) {
        toast.error(errorText(result.code));
        return false;
      }
      toast.success(success);
      await onChanged();
      return true;
    } finally {
      if (teaching) {
        inProgress.current = false;
        setPending(false);
      }
    }
  }

  function run(action: LessonAction, lesson: TeacherLesson) {
    switch (action) {
      case "publish":
        return call(lesson, "/publish", {}, t("actionDone"));
      case "restore":
        return call(lesson, "/restore", {}, t("actionDone"));
      case "hideFromSchedule":
      case "showOnSchedule": {
        const hidden = action === "hideFromSchedule";
        return call(
          lesson,
          "/schedule-visibility",
          { method: "PATCH", body: { hidden } },
          t(hidden ? "m03ScheduleLessonHidden" : "m03ScheduleLessonShown"),
        );
      }
      case "delete":
        return call(
          lesson,
          "",
          { method: "DELETE" },
          t("m03ScheduleDraftDeleted"),
        );
      case "copyLink":
        return void navigator.clipboard
          .writeText(lesson.meetingUrl ?? "")
          .then(() => toast.success(t("m03ScheduleLinkCopied")))
          .catch(() => toast.error(t("error")));
      case "edit":
        return setLessonMode({
          classId: lesson.classId,
          mode: { type: "edit", lesson },
        });
      case "makeup":
        return setLessonMode({
          classId: lesson.classId,
          mode: { type: "create", kind: "MAKEUP", makeupFor: lesson },
        });
      case "cancel":
      case "complete":
      case "reopen":
        return setReasonFor({ action, lesson });
    }
  }

  const dialogs = (
    <>
      {lessonMode ? (
        <LessonDialog
          classId={lessonMode.classId}
          mode={lessonMode.mode}
          open
          onOpenChange={(open) => !open && setLessonMode(null)}
          onSaved={() => void onChanged()}
          finalFocus={dialogFocus}
          teaching={teaching}
        />
      ) : null}
      {reasonFor?.action === "complete" ? (
        <CompleteLessonDialog
          lesson={reasonFor.lesson}
          now={now}
          title={t(reasonTitle.complete, { code: reasonFor.lesson.code })}
          teaching={teaching}
          finalFocus={dialogFocus}
          onAttendance={onAttendance}
          onClose={() => setReasonFor(null)}
          onDone={() => void onChanged()}
        />
      ) : reasonFor ? (
        <ReasonDialog
          open
          onOpenChange={(open) => !open && setReasonFor(null)}
          title={t(reasonTitle[reasonFor.action], {
            code: reasonFor.lesson.code,
          })}
          description={t(reasonHint[reasonFor.action])}
          finalFocus={dialogFocus}
          teaching={teaching}
          submitLabel={t(reasonTitle[reasonFor.action], {
            code: reasonFor.lesson.code,
          })}
          unavailable={
            reasonFor.action === "cancel" &&
            (!impact.isFetchedAfterMount ||
              impact.isFetching ||
              Boolean(impact.error))
          }
          destructive={reasonFor.action === "cancel"}
          successText={t("actionDone")}
          onSubmit={async (reason) =>
            apiRequest(
              `/api/m03/lessons/${reasonFor.lesson.id}/${reasonFor.action}`,
              {
                body: {
                  expectedVersion:
                    reasonFor.action === "cancel"
                      ? impact.data?.version
                      : reasonFor.lesson.version,
                  ...(reasonFor.action === "cancel" && impact.data
                    ? {
                        expectedPendingAssignments:
                          impact.data.pendingAssignments,
                      }
                    : {}),
                  ...(reason ? { reason } : {}),
                },
              },
            ).then((result) => {
              if (!result.ok && reasonFor.action === "cancel")
                void impact.refetch();
              return result;
            })
          }
          onDone={() => void onChanged()}
        >
          {reasonFor.action === "cancel" ? (
            impact.error ? (
              <div role="alert" className="grid gap-2 text-sm">
                <p>{errorText(impact.error.code)}</p>
                <button
                  type="button"
                  className="min-h-11 justify-self-start underline"
                  onClick={() => void impact.refetch()}
                >
                  {t("retry")}
                </button>
              </div>
            ) : (
              <p role="status" className="text-sm">
                {impact.isFetching || !impact.data
                  ? t("m05AssignmentsLoading")
                  : t("m05AssignmentsCancelLessonImpact", {
                      count: impact.data.pendingAssignments,
                    })}
              </p>
            )
          ) : null}
        </ReasonDialog>
      ) : null}
    </>
  );

  return { run, dialogs, pending };
}
