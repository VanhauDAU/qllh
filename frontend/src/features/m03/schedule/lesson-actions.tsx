"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "@qllh/ui/components/sonner";
import { apiRequest, useErrorText } from "@/lib/api-client";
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
  | "cancel"
  | "delete";

/** Thao tác hợp lệ cho một buổi theo trạng thái (thứ tự hiển thị). */
export function lessonActions(
  lesson: TeacherLesson,
  { canPublish }: { canPublish: boolean },
): LessonAction[] {
  const list: LessonAction[] = [];
  if (lesson.status === "DRAFT" && canPublish) list.push("publish");
  if (lesson.meetingUrl) list.push("copyLink");
  if (lesson.status !== "CANCELLED") list.push("edit");
  if (lesson.status === "SCHEDULED") list.push("complete");
  if (lesson.status === "COMPLETED") list.push("reopen");
  if (lesson.status === "CANCELLED") list.push("makeup", "restore");
  if (lesson.status === "SCHEDULED") list.push("cancel");
  if (lesson.status === "DRAFT") list.push("delete");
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
  complete: "m03ScheduleCompleteHint",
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
}: {
  now: number;
  onChanged: () => void;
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

  async function call(
    lesson: TeacherLesson,
    path: string,
    init: { method?: string },
    success: string,
  ) {
    const result = await apiRequest(`/api/m03/lessons/${lesson.id}${path}`, {
      ...init,
      body: { expectedVersion: lesson.version },
    });
    if (!result.ok) {
      toast.error(errorText(result.code));
      return;
    }
    toast.success(success);
    onChanged();
  }

  function run(action: LessonAction, lesson: TeacherLesson) {
    switch (action) {
      case "publish":
        return void call(lesson, "/publish", {}, t("actionDone"));
      case "restore":
        return void call(lesson, "/restore", {}, t("actionDone"));
      case "delete":
        return void call(
          lesson,
          "",
          { method: "DELETE" },
          t("m03ScheduleDraftDeleted"),
        );
      case "copyLink":
        return void navigator.clipboard
          .writeText(lesson.meetingUrl ?? "")
          .then(() => toast.success(t("m03ScheduleLinkCopied")));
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
          onSaved={onChanged}
        />
      ) : null}
      {reasonFor ? (
        <ReasonDialog
          open
          onOpenChange={(open) => !open && setReasonFor(null)}
          title={t(reasonTitle[reasonFor.action], {
            code: reasonFor.lesson.code,
          })}
          description={t(reasonHint[reasonFor.action])}
          submitLabel={t(reasonTitle[reasonFor.action], {
            code: reasonFor.lesson.code,
          })}
          destructive={reasonFor.action === "cancel"}
          reasonRequired={
            reasonFor.action !== "complete" ||
            new Date(reasonFor.lesson.endsAt).getTime() > now
          }
          successText={t("actionDone")}
          onSubmit={(reason) =>
            apiRequest(
              `/api/m03/lessons/${reasonFor.lesson.id}/${reasonFor.action}`,
              {
                body: {
                  expectedVersion: reasonFor.lesson.version,
                  ...(reason ? { reason } : {}),
                },
              },
            )
          }
          onDone={onChanged}
        />
      ) : null}
    </>
  );

  return { run, dialogs };
}
