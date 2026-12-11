"use client";
import { useState } from "react";
import Link from "next/link";
import { ExternalLink, History, PencilLine } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { Button } from "@qllh/ui/components/button";
import { Input } from "@qllh/ui/components/input";
import { Textarea } from "@qllh/ui/components/textarea";
import { cn } from "@qllh/ui/lib/utils";
import { MinuteField, StatusSegment, type Mark } from "../status";
import {
  suggestedMark,
  type Entry,
  type GridCell,
  type GridLesson,
} from "./grid-logic";
import type { CorrectionInput } from "./use-attendance-editing";

const REASONS = [
  "m03GridReasonMistake",
  "m03GridReasonStudentReport",
  "m03GridReasonJoinedLate",
] as const;

/**
 * Nội dung popover của một ô. Hai chế độ:
 * - nháp (ô chưa lưu): đổi trạng thái/phút muộn/ghi chú, áp dụng ngay vào nháp;
 * - sửa (ô đã lưu): bắt buộc lý do, có xác nhận "sửa lịch sử" khi quá hạn.
 */
export function AttendanceCellEditor({
  lesson,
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
  const [reason, setReason] = useState("");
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

  async function submitCorrection() {
    if (!cell.attendanceId) return;
    setBusy(true);
    const result = await onCorrect({
      attendanceId: cell.attendanceId,
      lesson,
      status,
      lateMinutes,
      studentNote: note,
      reason,
      historicalAdjustment: historical,
    });
    setBusy(false);
    if (result === "historical") setNeedsHistorical(true);
    else if (result) onClose();
  }

  return (
    <div className="grid gap-3">
      <div>
        <p className="font-semibold">{studentName}</p>
        <p className="text-xs text-muted-foreground">
          {lesson.code} ·{" "}
          {format.dateTime(new Date(lesson.startsAt), {
            weekday: "short",
            day: "2-digit",
            month: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
          })}
        </p>
      </div>
      {saved && (
        <p className="flex gap-2 rounded-lg bg-muted/60 p-2 text-xs text-muted-foreground">
          <PencilLine aria-hidden className="mt-0.5 size-3.5 shrink-0" />
          {t("m03GridCorrectHint")}
        </p>
      )}
      <StatusSegment
        value={status}
        onChange={(mark) => {
          setStatus(mark);
          if (!saved) onDraft({ ...entry(), status: mark });
        }}
        label={t("m03AttendanceMatrix")}
      />
      {status === "LATE" && (
        <MinuteField
          label={t("m03GridLateMinutes")}
          unit={t("m03AttendanceMinutes")}
          value={lateMinutes}
          onChange={setLateMinutes}
        />
      )}
      <label className="grid gap-1 text-xs font-medium">
        {t("m03GridStudentNote")}
        <Textarea
          rows={2}
          maxLength={1000}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          className="min-h-14 text-sm"
        />
        <span className="font-normal text-muted-foreground">
          {t("m03GridStudentNoteHint")}
        </span>
      </label>
      {saved && (
        <div className="grid gap-2">
          <label className="grid gap-1 text-xs font-medium">
            {t("m03GridReason")}
            <Input
              value={reason}
              maxLength={1000}
              onChange={(event) => setReason(event.target.value)}
              aria-required
            />
          </label>
          <div className="flex flex-wrap gap-1.5">
            {REASONS.map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setReason(t(key))}
                className={cn(
                  "rounded-full border px-2.5 py-1 text-xs transition-colors hover:bg-muted",
                  reason === t(key) && "border-primary text-primary",
                )}
              >
                {t(key)}
              </button>
            ))}
          </div>
          {needsHistorical && (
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
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
        <Link
          href={detailHref}
          className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-primary hover:underline"
        >
          <ExternalLink aria-hidden className="size-3.5" />
          {t("m03GridOpenLesson")}
        </Link>
        <div className="flex gap-2">
          {saved ? (
            <>
              <Button variant="ghost" size="sm" onClick={onClose}>
                {t("actionCancel")}
              </Button>
              <Button
                size="sm"
                disabled={
                  busy ||
                  unchanged ||
                  !reason.trim() ||
                  (needsHistorical && !historical)
                }
                onClick={() => void submitCorrection()}
              >
                {t("m03GridSaveCorrection")}
              </Button>
            </>
          ) : (
            <>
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
                onClick={() => {
                  onDraft(entry());
                  onClose();
                }}
              >
                {t("m03GridApply")}
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
