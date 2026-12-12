"use client";
import { useRef, useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@qllh/ui/components/button";
import { Popover, PopoverContent } from "@qllh/ui/components/popover";
import { attendanceHref } from "../links";
import { StatusBadge, StatusSegment, type Mark } from "../status";
import { AttendanceCellEditor } from "./attendance-cell-editor";
import {
  effectiveMark,
  suggestedMark,
  type Entry,
  type GridCell,
  type GridLesson,
} from "./grid-logic";
import type { useAttendanceEditing } from "./use-attendance-editing";

/**
 * Điểm danh của học viên trong buổi — đúng luồng chuẩn: buổi chưa lưu thì đổi
 * vào nháp (mặc định Có mặt); ô đã lưu thì sửa qua hộp có lý do.
 */
export function AttendanceRow({
  classId,
  studentName,
  membershipId,
  editable,
  lesson,
  cell,
  editing,
  compact = false,
}: {
  classId: string;
  studentName: string;
  membershipId: string;
  editable: boolean;
  lesson: GridLesson;
  cell: GridCell;
  editing: ReturnType<typeof useAttendanceEditing>;
  compact?: boolean;
}) {
  const t = useTranslations();
  const anchor = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const [editor, setEditor] = useState<{ preset: Mark | null } | null>(null);
  const draft = editing.draftFor(lesson)[membershipId] ?? null;
  const shown = effectiveMark(cell, draft);
  const saved = Boolean(cell.status && cell.attendanceId);
  const canEdit = editable && lesson.state === "open" && cell.eligible;
  const absent =
    shown.mark === "EXCUSED_ABSENCE" || shown.mark === "UNEXCUSED_ABSENCE";

  const setDraft = (entry: Entry | null) =>
    editing.setMark(
      lesson,
      membershipId,
      // Trùng mặc định và không có ghi chú/phút muộn → không cần nháp.
      entry &&
        entry.status === suggestedMark(cell) &&
        !entry.studentNote &&
        (!compact || entry.earlyLeaveMinutes == null) &&
        entry.lateMinutes == null
        ? null
        : entry,
    );

  const openEditor = (preset: Mark | null) => {
    opener.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    setEditor({ preset });
  };

  const choose = (mark: Mark) => {
    if (mark === shown.mark) return;
    if (saved) {
      openEditor(mark);
      return false;
    }
    setDraft({
      membershipId,
      status: mark,
      lateMinutes: mark === "LATE" ? (draft?.lateMinutes ?? null) : null,
      earlyLeaveMinutes: draft?.earlyLeaveMinutes ?? null,
      studentNote: draft?.studentNote ?? null,
    });
  };

  return (
    <section className={compact ? "min-w-0" : "space-y-2"}>
      {!compact ? (
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">{t("m04FbAttendance")}</h3>
          {canEdit ? (
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t("m04FbEditAttendance", { name: studentName })}
              title={t("m04FbEditAttendance", { name: studentName })}
              onClick={() => openEditor(null)}
            >
              <SlidersHorizontal aria-hidden />
            </Button>
          ) : null}
        </div>
      ) : null}
      <div
        ref={anchor}
        className={compact ? "flex min-w-0 items-center gap-1" : undefined}
      >
        {canEdit ? (
          <StatusSegment
            value={shown.mark}
            onChange={choose}
            label={
              compact
                ? t("teachStudentAttendance", { name: studentName })
                : t("m04FbAttendance")
            }
            compact={compact}
            className={compact ? "min-w-0 flex-1" : undefined}
          />
        ) : !compact || cell.status || lesson.state === "open" ? (
          <StatusBadge status={shown.mark} />
        ) : null}
        {compact && canEdit ? (
          <Button
            variant="ghost"
            size="icon"
            className="-mr-2 size-11 shrink-0 text-muted-foreground"
            aria-label={t("m04FbEditAttendance", { name: studentName })}
            onClick={() => openEditor(null)}
          >
            <SlidersHorizontal aria-hidden />
          </Button>
        ) : null}
      </div>
      {!compact ? (
        <p className="text-xs text-muted-foreground">
          {absent
            ? t("m04FbAbsentHint")
            : saved
              ? t("m04FbAttendanceSaved")
              : t("m04FbAttendanceDefault")}
        </p>
      ) : null}
      <Popover
        open={canEdit && Boolean(editor)}
        onOpenChange={(open) => {
          if (!open) setEditor(null);
        }}
      >
        {canEdit && editor && anchor.current ? (
          <PopoverContent
            anchor={anchor.current}
            side="bottom"
            align="center"
            finalFocus={compact ? () => opener.current : undefined}
            className={
              compact
                ? "w-[min(22rem,calc(100vw-2rem))] motion-reduce:animate-none [&_button]:min-h-11"
                : "w-[min(22rem,calc(100vw-2rem))]"
            }
          >
            <AttendanceCellEditor
              key={`${lesson.id}-${membershipId}-${editor.preset}`}
              lesson={lesson}
              cell={cell}
              studentName={studentName}
              membershipId={membershipId}
              draft={draft}
              preset={editor.preset}
              compact={compact}
              detailHref={attendanceHref(classId, lesson.id)}
              onDraft={setDraft}
              onCorrect={editing.correct}
              onClose={() => setEditor(null)}
            />
          </PopoverContent>
        ) : null}
      </Popover>
    </section>
  );
}
