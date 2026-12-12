"use client";
import { useState } from "react";
import Link from "next/link";
import { ExternalLink, History, Plus } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { Button } from "@qllh/ui/components/button";
import { Textarea } from "@qllh/ui/components/textarea";
import { MinuteField, StatusSegment, type Mark } from "../status";
import {
  suggestedMark,
  type Entry,
  type GridCell,
  type GridLesson,
} from "./grid-logic";
import { AttendanceHistory, useMarkLabel } from "./attendance-history";
import type { CorrectionInput } from "./use-attendance-editing";

/**
 * Nội dung popover của một ô. Hai chế độ:
 * - nháp (ô chưa lưu): đổi trạng thái/phút muộn/ghi chú, áp dụng ngay vào nháp;
 * - sửa (ô đã lưu): không hỏi lý do (chủ dự án chốt 12/12/2026, server M03
 *   vẫn bắt buộc có lý do) — tự sinh lý do mô tả đúng thay đổi ("Có mặt →
 *   Muộn (10 phút)") để lịch sử đọc được; xác nhận "sửa lịch sử" khi quá
 *   hạn; xem "Lịch sử sửa" của ô ngay trong hộp.
 * Gọn: 4 trạng thái lưới 2×2, ghi chú cho học viên chỉ mở khi cần.
 */
export function AttendanceCellEditor({
  lesson,
  compact = false,
  cell,
  studentName,
  membershipId,
  draft,
  preset,
  onDraft,
  onCorrect,
  onClose,
  detailHref,
}: {
  detailHref: string;
  lesson: GridLesson;
  compact?: boolean;
  cell: GridCell;
  studentName: string;
  membershipId: string;
  draft: Entry | null;
  preset: Mark | null;
  onDraft: (entry: Entry | null) => void;
  onCorrect: (input: CorrectionInput) => Promise<boolean | "historical">;
  onClose: () => void;
}) {
  const t = useTranslations();
  const format = useFormatter();
  const markLabel = useMarkLabel();
  const saved = Boolean(cell.attendanceId && cell.status);
  const initialStatus: Mark =
    preset ?? cell.status ?? draft?.status ?? suggestedMark(cell);
  const [status, setStatus] = useState<Mark>(initialStatus);
  const [lateMinutes, setLateMinutes] = useState<number | null>(
    saved ? cell.lateMinutes : (draft?.lateMinutes ?? null),
  );
  const [note, setNote] = useState(
    (saved ? cell.studentNote : draft?.studentNote) ?? "",
  );
  const [noteOpen, setNoteOpen] = useState(Boolean(note));
  const [historical, setHistorical] = useState(false);
  const [needsHistorical, setNeedsHistorical] = useState(cell.historical);
  const [busy, setBusy] = useState(false);

  const entry = (): Entry => ({
    membershipId,
    status,
    lateMinutes: status === "LATE" ? lateMinutes : null,
    earlyLeaveMinutes: draft?.earlyLeaveMinutes ?? null,
    studentNote: note.trim() ? note : null,
  });
  const unchanged =
    saved &&
    status === cell.status &&
    (status !== "LATE" || lateMinutes === cell.lateMinutes) &&
    (note.trim() || null) === (cell.studentNote ?? null);

  /** Lý do tự sinh: nói rõ đổi gì (lịch sử/đối soát đọc được), không hỏi. */
  const autoReason = () => {
    const from = {
      status: cell.status,
      lateMinutes: cell.status === "LATE" ? cell.lateMinutes : null,
    };
    const to = {
      status,
      lateMinutes: status === "LATE" ? lateMinutes : null,
    };
    if (from.status === to.status && from.lateMinutes === to.lateMinutes)
      return t("m03GridAutoReasonNote");
    return t("m03GridAutoReason", {
      from: markLabel(from),
      to: markLabel(to),
    });
  };

  async function submitCorrection() {
    if (!cell.attendanceId) return;
    setBusy(true);
    const result = await onCorrect({
      attendanceId: cell.attendanceId,
      lesson,
      status,
      lateMinutes,
      studentNote: note,
      reason: autoReason(),
      historicalAdjustment: historical,
    });
    setBusy(false);
    if (result === "historical") setNeedsHistorical(true);
    else if (result) onClose();
  }

  const changed = saved && !unchanged;

  return (
    <div className="grid gap-3">
      <div className="min-w-0">
        <p className="truncate font-semibold">{studentName}</p>
        <p className="text-xs text-muted-foreground">
          {lesson.code} ·{" "}
          {format.dateTime(new Date(lesson.startsAt), {
            weekday: "short",
            day: "2-digit",
            month: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
          })}
          {saved ? ` · ${t("m03GridSavedShort")}` : ""}
        </p>
      </div>
      <StatusSegment
        value={status}
        onChange={(mark) => {
          setStatus(mark);
          if (!saved) onDraft({ ...entry(), status: mark });
        }}
        label={t("m03AttendanceMatrix")}
        className="grid-cols-2"
      />
      {status === "LATE" && (
        <MinuteField
          label={t("m03GridLateMinutes")}
          unit={t("m03AttendanceMinutes")}
          value={lateMinutes}
          onChange={setLateMinutes}
        />
      )}
      {noteOpen ? (
        <label className="grid gap-1 text-xs font-medium">
          <span>
            {t("m03GridStudentNote")}{" "}
            <span className="font-normal text-muted-foreground">
              · {t("m03GridStudentNoteHint")}
            </span>
          </span>
          <Textarea
            rows={2}
            maxLength={1000}
            value={note}
            autoFocus={!note}
            onChange={(event) => setNote(event.target.value)}
            className="min-h-14 text-sm"
          />
        </label>
      ) : (
        <button
          type="button"
          onClick={() => setNoteOpen(true)}
          className="inline-flex w-fit items-center gap-1 text-xs text-muted-foreground hover:text-primary focus-visible:outline-2 focus-visible:outline-ring"
        >
          <Plus aria-hidden className="size-3.5" />
          {t("m03GridAddNote")}
        </button>
      )}
      {saved && cell.attendanceId ? (
        <AttendanceHistory attendanceId={cell.attendanceId} />
      ) : null}
      {changed && needsHistorical && (
        <label className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-2 text-xs">
          <input
            type="checkbox"
            checked={historical}
            onChange={(event) => setHistorical(event.target.checked)}
            className="mt-0.5"
          />
          <History aria-hidden className="mt-0.5 size-3.5 shrink-0" />
          {t("m03GridHistorical")}
        </label>
      )}
      <div className="flex items-center justify-between gap-2 border-t pt-3">
        <Link
          href={detailHref}
          className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-primary hover:underline"
        >
          <ExternalLink aria-hidden className="size-3.5" />
          {t("m03GridOpenLessonShort")}
        </Link>
        {saved ? (
          <Button
            size="sm"
            variant={compact ? "outline" : "default"}
            disabled={busy || unchanged || (needsHistorical && !historical)}
            onClick={() => void submitCorrection()}
          >
            {t("m03GridSaveCorrection")}
          </Button>
        ) : (
          <div className="flex gap-2">
            {draft && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  onDraft(null);
                  onClose();
                }}
              >
                {t("m03GridClearMark")}
              </Button>
            )}
            <Button
              size="sm"
              variant={compact ? "outline" : "default"}
              onClick={() => {
                onDraft(entry());
                onClose();
              }}
            >
              {t("m03GridApply")}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
