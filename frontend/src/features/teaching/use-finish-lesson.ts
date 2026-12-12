"use client";

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "@qllh/ui/components/sonner";
import type { useAttendanceEditing } from "@/features/m03/attendance/grid/use-attendance-editing";
import type { GridMatrix } from "@/features/m03/attendance/grid/grid-logic";
import { completeLesson } from "@/features/m03/schedule/lesson-actions";
import type { FeedbackBoard } from "@/features/m04/feedback/types";
import type { useFeedbackDrafts } from "@/features/m04/feedback/use-feedback-drafts";
import type { useSendLessonFeedback } from "@/features/m04/feedback/use-send-lesson-feedback";
import { ApiQueryError, useApiQuery } from "@/lib/api-query";
import {
  finishBlock,
  finishColumn,
  needsFinishReason,
  runFinishLesson,
  type FinishLessonDetail,
  type FinishStep,
  type FinishStepState,
} from "./finish-lesson-logic";

export type LessonRefetch = ReturnType<
  typeof useApiQuery<FinishLessonDetail>
>["refetch"];
type Progress = Partial<Record<FinishStep, FinishStepState>>;

export function useFinishLesson({
  lesson,
  now,
  online,
  matrix,
  board,
  editing,
  drafts,
  sendFeedback,
  reloadLesson,
  onDone,
}: {
  lesson: FinishLessonDetail["lesson"];
  now: number;
  online: boolean;
  matrix: ReturnType<typeof useApiQuery<GridMatrix>>;
  board: ReturnType<typeof useApiQuery<FeedbackBoard>>;
  editing: ReturnType<typeof useAttendanceEditing>;
  drafts: ReturnType<typeof useFeedbackDrafts>;
  sendFeedback: ReturnType<typeof useSendLessonFeedback>["send"];
  reloadLesson: LessonRefetch;
  onDone: () => Promise<void>;
}) {
  const t = useTranslations();
  const [open, setOpen] = useState(false);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<Progress>({});
  const lock = useRef(false);
  const hasAttendanceConflict = (data: GridMatrix | undefined) => {
    const roster = finishColumn(data, lesson.id);
    return Boolean(
      data &&
      roster &&
      editing.conflictFor(roster.column, data.rows, roster.index),
    );
  };
  const attendanceConflict = hasAttendanceConflict(matrix.data);
  const feedbackConflict = drafts.hasConflict;
  const serverRequiresReason =
    progress.complete?.status === "error" &&
    progress.complete.code === "EARLY_NEEDS_REASON";
  const early = serverRequiresReason || needsFinishReason(lesson.endsAt, now);

  async function readLesson() {
    const result = await reloadLesson({ throwOnError: true });
    if (!result.data) throw new ApiQueryError("FINISH_NOT_AVAILABLE");
    return result.data;
  }

  async function readRecords() {
    const [attendance, feedback] = await Promise.all([
      matrix.refetch({ throwOnError: true }),
      board.refetch({ throwOnError: true }),
    ]);
    if (!attendance.data || !feedback.data)
      throw new ApiQueryError("FINISH_NOT_AVAILABLE");
    return { matrix: attendance.data, board: feedback.data };
  }

  function changeOpen(value: boolean) {
    if (lock.current) return false;
    if (value) {
      setProgress({});
      // Ưu tiên bản mới khi mở, rồi kiểm tra lại ngay trước lúc ghi.
      void Promise.all([reloadLesson(), matrix.refetch(), board.refetch()]);
    }
    setOpen(value);
    return true;
  }

  async function submit(reason: string, ids: readonly string[]) {
    if (
      lock.current ||
      !online ||
      finishBlock({ attendanceConflict, feedbackConflict, early, reason })
    )
      return;
    lock.current = true;
    setRunning(true);
    setProgress((current) =>
      Object.fromEntries(
        Object.entries(current).filter(([, value]) => value.status === "done"),
      ),
    );
    const startedAt = Date.now();
    let clockOffset = now - startedAt;
    try {
      const ok = await runFinishLesson(
        {
          readLesson,
          readRecords: async () => {
            const records = await readRecords();
            clockOffset = Date.parse(records.matrix.now) - Date.now();
            return records;
          },
          flush: async () => {
            const attendance = await editing.flushLesson(lesson.id);
            return attendance && (await drafts.flush(true));
          },
          save: (latest, roster) =>
            editing.saveLesson(roster.column, latest.rows, roster.index, {
              quiet: true,
              classStatus: latest.classroom.status,
            }),
          send: (pending) => sendFeedback(pending, { prepared: true }),
          complete: completeLesson,
          failureCode: (error) =>
            error instanceof ApiQueryError ? error.code : "INTERNAL_ERROR",
        },
        {
          requestedIds: ids,
          reason,
          attendanceConflict: hasAttendanceConflict,
          feedbackConflict,
          unsynced: editing.hasUnsynced || drafts.hasUnsynced,
          now: () => Date.now() + clockOffset,
        },
        (step, state) => {
          setProgress((current) =>
            current[step]?.status === "done" && state.status === "skipped"
              ? current
              : { ...current, [step]: state },
          );
        },
      );
      if (!ok) return;
      setOpen(false);
      toast.success(t("teachFinishDone"));
      await onDone();
    } finally {
      lock.current = false;
      setRunning(false);
    }
  }

  return {
    open,
    changeOpen,
    running,
    progress,
    early,
    attendanceConflict,
    feedbackConflict,
    submit,
  };
}
