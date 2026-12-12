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
import {
  prepareFeedbackSend,
  type ConfirmedFeedback,
  type SendItem,
} from "./send-review";
import type { FeedbackBoard } from "./types";
import type { useFeedbackDrafts } from "./use-feedback-drafts";

type Sent = { sent: number; updated: number };
/** Tên hiện trong thông báo; nhiều hơn thì rút gọn. */
const NAMES_SHOWN = 3;

/** Gửi nhận xét qua luồng chung: lưu phần đang soạn, lưu điểm danh nếu cần, rồi gửi. */
export function useSendLessonFeedback({
  lessonId,
  lesson,
  matrix,
  lessonIndex,
  drafts,
  editing,
  reloadMatrix,
  readBoard,
  onSettled,
}: {
  lessonId: string;
  lesson: GridLesson | undefined;
  matrix: GridMatrix | undefined;
  lessonIndex: number;
  drafts: ReturnType<typeof useFeedbackDrafts>;
  editing: ReturnType<typeof useAttendanceEditing>;
  reloadMatrix: () => unknown;
  /** Đọc lại bảng nhận xét; `undefined` khi không tải được. */
  readBoard: () => Promise<FeedbackBoard | undefined>;
  onSettled?: () => void;
}) {
  const t = useTranslations();
  const errorText = useErrorText();
  const busy = useRef(false);
  const [sending, setSending] = useState(false);
  const attendanceUnsaved = lesson?.attendanceVersion === 0;

  /** Một lượt gửi tại một thời điểm, kể cả bấm hai lần liền nhau. */
  async function exclusive(task: () => Promise<ApiResult<Sent>>) {
    if (busy.current) return { ok: false, code: "FEEDBACK_NOT_READY" } as const;
    busy.current = true;
    setSending(true);
    try {
      return await task();
    } finally {
      setSending(false);
      busy.current = false;
      onSettled?.();
    }
  }

  /** Gửi theo lô. Lô lỗi thì dừng; lô trước đã gửi sẽ không gửi lại. */
  async function deliver(items: readonly SendItem[]): Promise<ApiResult<Sent>> {
    const totals = { sent: 0, updated: 0 };
    for (let i = 0; i < items.length; i += FEEDBACK_LIMITS.sendBatchMax) {
      const result = await apiRequest<Sent>(
        `/api/m04/lessons/${encodeURIComponent(lessonId)}/feedback/send`,
        { body: { items: items.slice(i, i + FEEDBACK_LIMITS.sendBatchMax) } },
      );
      if (!result.ok) {
        await readBoard();
        return result;
      }
      totals.sent += result.data.sent;
      totals.updated += result.data.updated;
    }
    await readBoard();
    drafts.reset();
    return { ok: true, data: totals };
  }

  /** Trang kết thúc buổi tự lưu, tự so và tự hiện kết quả từng bước. */
  const sendItems = (items: readonly SendItem[]) =>
    exclusive(() => deliver(items));

  const send = (confirmed: readonly ConfirmedFeedback[]) =>
    exclusive(async () => {
      if (!lesson || !matrix || lessonIndex < 0)
        return { ok: false, code: "FEEDBACK_NOT_READY" };
      if (!(await drafts.flush()))
        return { ok: false, code: "FEEDBACK_DRAFT_FAILED" };
      const board = await readBoard();
      if (!board) {
        toast.error(errorText("NETWORK_ERROR"));
        return { ok: false, code: "NETWORK_ERROR" };
      }
      const { changed, items } = prepareFeedbackSend(confirmed, board);
      if (changed.length) {
        const more = changed.length - NAMES_SHOWN;
        toast.warning(t("m04FbPreviewChanged"), {
          description:
            changed.slice(0, NAMES_SHOWN).join(", ") +
            (more > 0 ? ` +${more}` : ""),
        });
        return { ok: false, code: "FEEDBACK_PREVIEW_CHANGED" };
      }
      if (attendanceUnsaved) {
        const ok = await editing.saveLesson(lesson, matrix.rows, lessonIndex, {
          silent: true,
          classStatus: matrix.classroom.status,
        });
        if (!ok) return { ok: false, code: "FEEDBACK_ATTENDANCE_REQUIRED" };
      }
      const result = await deliver(items);
      if (!result.ok) {
        // Điểm danh có thể đã lưu dù nhận xét chưa gửi được.
        toast.error(errorText(result.code), {
          description: attendanceUnsaved
            ? t("m04FbSendFailedAttendanceSaved")
            : undefined,
        });
        if (attendanceUnsaved) await reloadMatrix();
        return result;
      }
      const count = result.data.sent + result.data.updated;
      if (count) toast.success(t("m04FbSentToast", { count }));
      return result;
    });

  return { send, sendItems, sending };
}
