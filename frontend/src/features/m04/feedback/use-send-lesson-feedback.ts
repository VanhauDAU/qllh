"use client";
import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "@qllh/ui/components/sonner";
import { apiRequest, useErrorText } from "@/lib/api-client";
import type {
  GridLesson,
  GridMatrix,
} from "@/features/m03/attendance/grid/grid-logic";
import type { useAttendanceEditing } from "@/features/m03/attendance/grid/use-attendance-editing";
import type { useFeedbackDrafts } from "./use-feedback-drafts";

/** Gửi nhận xét qua luồng chung: lưu phần đang soạn, lưu điểm danh nếu cần, rồi gửi. */
export function useSendLessonFeedback({
  lessonId,
  lesson,
  matrix,
  lessonIndex,
  drafts,
  editing,
  reloadMatrix,
  reloadFeedback,
  onSettled,
}: {
  lessonId: string;
  lesson: GridLesson | undefined;
  matrix: GridMatrix | undefined;
  lessonIndex: number;
  drafts: ReturnType<typeof useFeedbackDrafts>;
  editing: ReturnType<typeof useAttendanceEditing>;
  reloadMatrix: () => unknown;
  reloadFeedback: () => unknown;
  onSettled?: () => void;
}) {
  const t = useTranslations();
  const errorText = useErrorText();
  const busy = useRef(false);
  const [sending, setSending] = useState(false);
  const attendanceUnsaved = lesson?.attendanceVersion === 0;

  const send = async (ids: string[] | null) => {
    if (busy.current || !lesson || !matrix || lessonIndex < 0) return;
    busy.current = true;
    setSending(true);
    try {
      if (!(await drafts.flush())) return;
      if (attendanceUnsaved) {
        const ok = await editing.saveLesson(lesson, matrix.rows, lessonIndex, {
          silent: true,
          classStatus: matrix.classroom.status,
        });
        if (!ok) return;
      }
      const result = await apiRequest<{ sent: number; updated: number }>(
        `/api/m04/lessons/${encodeURIComponent(lessonId)}/feedback/send`,
        { body: ids ? { membershipIds: ids } : { all: true } },
      );
      if (!result.ok) {
        // Hai bước riêng: điểm danh có thể đã lưu dù nhận xét chưa gửi được —
        // nói rõ để giáo viên không lưu lại lần nữa mà chỉ cần gửi lại.
        toast.error(errorText(result.code), {
          description: attendanceUnsaved
            ? t("m04FbSendFailedAttendanceSaved")
            : undefined,
        });
        if (attendanceUnsaved) await reloadMatrix();
        return;
      }
      const count = result.data.sent + result.data.updated;
      if (count) toast.success(t("m04FbSentToast", { count }));
      await reloadFeedback();
      drafts.reset();
    } finally {
      setSending(false);
      busy.current = false;
      onSettled?.();
    }
  };

  return { send, sending };
}
