"use client";
import { useRef, useState } from "react";
import { FEEDBACK_LIMITS } from "@qllh/domain/client";
import { useTranslations } from "next-intl";
import { toast } from "@qllh/ui/components/sonner";
import { apiRequest, useErrorText, type ApiResult } from "@/lib/api-client";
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

  const send = async (
    ids: string[] | null,
    { prepared = false }: { prepared?: boolean } = {},
  ): Promise<ApiResult<{ sent: number; updated: number }>> => {
    if (busy.current || (!prepared && (!lesson || !matrix || lessonIndex < 0)))
      return { ok: false, code: "FEEDBACK_NOT_READY" };
    busy.current = true;
    setSending(true);
    try {
      // Trang kết thúc buổi gọi riêng hai bước chuẩn bị để hiện tiến độ.
      if (!prepared) {
        if (!(await drafts.flush()))
          return { ok: false, code: "FEEDBACK_DRAFT_FAILED" };
        if (attendanceUnsaved && lesson && matrix) {
          const ok = await editing.saveLesson(
            lesson,
            matrix.rows,
            lessonIndex,
            {
              silent: true,
              classStatus: matrix.classroom.status,
            },
          );
          if (!ok) return { ok: false, code: "FEEDBACK_ATTENDANCE_REQUIRED" };
        }
      }
      const batches: (string[] | null)[] = [ids];
      if (prepared && ids && ids.length > FEEDBACK_LIMITS.sendBatchMax) {
        batches.length = 0;
        for (let i = 0; i < ids.length; i += FEEDBACK_LIMITS.sendBatchMax)
          batches.push(ids.slice(i, i + FEEDBACK_LIMITS.sendBatchMax));
      }
      const totals = { sent: 0, updated: 0 };
      for (const batch of batches) {
        const result = await apiRequest<{ sent: number; updated: number }>(
          `/api/m04/lessons/${encodeURIComponent(lessonId)}/feedback/send`,
          { body: batch ? { membershipIds: batch } : { all: true } },
        );
        if (!result.ok) {
          if (!prepared) {
            // Điểm danh có thể đã lưu dù nhận xét chưa gửi được.
            toast.error(errorText(result.code), {
              description: attendanceUnsaved
                ? t("m04FbSendFailedAttendanceSaved")
                : undefined,
            });
            if (attendanceUnsaved) await reloadMatrix();
          } else await reloadFeedback();
          return result;
        }
        totals.sent += result.data.sent;
        totals.updated += result.data.updated;
      }
      const count = totals.sent + totals.updated;
      if (!prepared && count) toast.success(t("m04FbSentToast", { count }));
      await reloadFeedback();
      drafts.reset();
      return { ok: true, data: totals };
    } finally {
      setSending(false);
      busy.current = false;
      onSettled?.();
    }
  };

  return { send, sending };
}
