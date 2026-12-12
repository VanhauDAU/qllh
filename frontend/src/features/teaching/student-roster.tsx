"use client";

import { useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ClipboardCheck, FileClock, LoaderCircle } from "lucide-react";
import { classAllows } from "@qllh/domain/client";
import { Button } from "@qllh/ui/components/button";
import { Input } from "@qllh/ui/components/input";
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
import { cn } from "@qllh/ui/lib/utils";
import { AttendanceConflicts } from "@/features/m03/attendance/attendance-conflicts";
import {
  columnSummary,
  type GridMatrix,
} from "@/features/m03/attendance/grid/grid-logic";
import type { useAttendanceEditing } from "@/features/m03/attendance/grid/use-attendance-editing";
import { MARKS, MARK_STYLE } from "@/features/m03/attendance/status";
import { AbsenceReviewPanel } from "@/features/m03/attendance/teacher-absences";
import {
  useLessonTime,
  type TeacherLesson,
} from "@/features/m03/schedule/schedule-parts";
import type { FeedbackBoard } from "@/features/m04/feedback/types";
import type { useFeedbackDrafts } from "@/features/m04/feedback/use-feedback-drafts";
import { useSendLessonFeedback } from "@/features/m04/feedback/use-send-lesson-feedback";
import { attendanceCounts, matchesStudentName } from "./teaching-logic";
import {
  StudentFeedbackSheet,
  useFeedbackSheet,
} from "./student-feedback-sheet";
import { StudentRosterRow } from "./student-roster-row";
import { TeachingSheet } from "./teaching-sheet";
import { SectionFailure, SectionLoading } from "./teaching-section-state";

export function StudentRoster({
  lesson,
  classStatus,
  matrix,
  board,
  editing,
  drafts,
  online,
  updating,
  reloadRecords,
  matrixError,
  boardError,
  reloadBoard,
}: {
  lesson: TeacherLesson;
  classStatus: string;
  matrix: GridMatrix | undefined;
  board: FeedbackBoard | undefined;
  editing: ReturnType<typeof useAttendanceEditing>;
  drafts: ReturnType<typeof useFeedbackDrafts>;
  online: boolean;
  updating: boolean;
  reloadRecords: () => unknown;
  reloadBoard: () => unknown;
  matrixError?: string;
  boardError?: string;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const time = useLessonTime();
  const heading = useRef<HTMLHeadingElement>(null);
  const saveButton = useRef<HTMLButtonElement>(null);
  const absenceButton = useRef<HTMLButtonElement>(null);
  const [search, setSearch] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [savingConfirmed, setSavingConfirmed] = useState(false);
  const saveLock = useRef(false);
  const [absences, setAbsences] = useState(false);
  const saving = savingConfirmed || editing.savingLessons.has(lesson.id);
  const sheet = useFeedbackSheet(lesson.id);
  const lessonIndex =
    matrix?.lessons.findIndex((item) => item.id === lesson.id) ?? -1;
  const column = matrix?.lessons[lessonIndex];
  const recordsAllowed = classAllows("attendance", classStatus);
  const attendanceOpen =
    recordsAllowed && column?.state === "open" && !updating;
  const feedbackOpen =
    classAllows("feedback", classStatus) &&
    Boolean(board?.lesson.open) &&
    !updating;
  const studentsById = useMemo(
    () =>
      new Map(
        (board?.students ?? []).map((student) => [
          student.membershipId,
          student,
        ]),
      ),
    [board?.students],
  );

  const flow = useSendLessonFeedback({
    lessonId: lesson.id,
    lesson: column,
    matrix,
    lessonIndex,
    drafts,
    editing,
    reloadMatrix: reloadRecords,
    reloadFeedback: reloadBoard,
  });

  if (lesson.status === "DRAFT")
    return (
      <p className="text-sm text-muted-foreground">{t("teachDraftRoster")}</p>
    );
  if (lesson.status === "CANCELLED")
    return (
      <p className="text-sm wrap-break-word text-muted-foreground">
        {lesson.cancelReason || t("m03LessonCancelled")}
      </p>
    );
  if (matrixError && (!matrix || !column))
    return <SectionFailure code={matrixError} retry={reloadRecords} />;
  if (!matrix || !column) return <SectionLoading rows={3} />;

  const marks = editing.draftFor(column);
  const summary = columnSummary(column, matrix.rows, lessonIndex, marks);
  const counts = attendanceCounts(matrix.rows, lessonIndex, marks);
  const rows = matrix.rows.filter((row) => row.cells[lessonIndex]?.eligible);
  const filtered =
    rows.length > 10
      ? rows.filter((row) =>
          matchesStudentName(row.studentName, search, locale),
        )
      : rows;
  const conflict = editing.conflictFor(column, matrix.rows, lessonIndex);
  const canSave = attendanceOpen && online && summary.ready && !conflict;
  const status = !recordsAllowed
    ? t("teachReadOnly")
    : column.state === "upcoming"
      ? t("teachAttendanceOpens", {
          time: time.time(lesson.startsAt, lesson.timezone),
        })
      : summary.eligible
        ? t(
            summary.saved === summary.eligible
              ? "teachAttendanceSaved"
              : "m03GridUnsaved",
          )
        : null;

  return (
    <section className="min-w-0 space-y-3" aria-labelledby="teach-roster-title">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div>
          <h2
            ref={heading}
            id="teach-roster-title"
            tabIndex={-1}
            className="text-base font-semibold"
          >
            {t("navStudents")}
          </h2>
          {status ? (
            <p className="text-xs text-muted-foreground">{status}</p>
          ) : null}
        </div>
        {(attendanceOpen && summary.ready) || saving ? (
          <Button
            ref={saveButton}
            variant="outline"
            className="min-h-11"
            disabled={!canSave || saving}
            onClick={() => setConfirm(true)}
          >
            {saving ? (
              <LoaderCircle aria-hidden className="motion-safe:animate-spin" />
            ) : (
              <ClipboardCheck aria-hidden />
            )}
            {t(saving ? "teachSavingAttendance" : "teachSaveAttendance")}
          </Button>
        ) : null}
      </div>
      {column.state === "open" && rows.length ? (
        <ul
          className="flex flex-wrap gap-1.5"
          aria-label={t("m04FbAttendance")}
        >
          {MARKS.map((mark) => {
            const style = MARK_STYLE[mark];
            return (
              <li
                key={mark}
                className={cn(
                  "flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs tabular-nums",
                  style.color,
                )}
              >
                <style.icon aria-hidden className="size-3" /> {t(style.short)}{" "}
                {counts[mark]}
              </li>
            );
          })}
        </ul>
      ) : null}
      {column.pendingAbsences > 0 && recordsAllowed ? (
        <Button
          ref={absenceButton}
          variant="outline"
          className="min-h-11 max-w-full whitespace-normal"
          disabled={!online}
          onClick={() => setAbsences(true)}
        >
          <FileClock aria-hidden />
          {t("teachPendingAbsences", { count: column.pendingAbsences })}
        </Button>
      ) : null}
      <AttendanceConflicts
        editing={editing}
        lessons={matrix.lessons}
        rows={matrix.rows}
        readOnly={!attendanceOpen}
        lessonId={lesson.id}
      />

      {boardError ? (
        <SectionFailure code={boardError} retry={reloadBoard} />
      ) : null}
      {matrixError ? (
        <SectionFailure code={matrixError} retry={reloadRecords} />
      ) : null}
      {rows.length > 10 ? (
        <Input
          value={search}
          className="min-h-11"
          type="search"
          aria-label={t("teachSearchStudent")}
          placeholder={t("teachSearchStudent")}
          onChange={(event) => setSearch(event.target.value)}
        />
      ) : null}
      {filtered.length ? (
        <ul className="divide-y border-y">
          {filtered.map((row) => (
            <StudentRosterRow
              key={row.membershipId}
              row={row}
              cell={row.cells[lessonIndex]!}
              lesson={column}
              classId={lesson.classId}
              editing={editing}
              student={studentsById.get(row.membershipId)}
              drafts={drafts}
              attendanceEditable={attendanceOpen && !saving}
              feedbackEditable={feedbackOpen}
              feedbackLoading={!board && !boardError}
              onOpenFeedback={sheet.open}
            />
          ))}
        </ul>
      ) : (
        <p className="py-2 text-sm text-muted-foreground">
          {t(rows.length ? "teachNoMatchingStudents" : "m04FbNoStudents")}
        </p>
      )}

      <StudentFeedbackSheet
        classId={lesson.classId}
        students={board?.students ?? []}
        sheet={sheet}
        drafts={drafts}
        flow={flow}
        editable={feedbackOpen}
        canSend={online && !saving && !conflict}
        attendanceUnsaved={column.attendanceVersion === 0}
        emailEnabled={Boolean(board?.emailEnabled)}
        fallbackFocus={() => heading.current}
      />

      <TeachingSheet
        open={absences && recordsAllowed}
        onClose={() => setAbsences(false)}
        title={t("m03AttendanceAbsencesPending")}
        finalFocus={() => absenceButton.current ?? heading.current}
      >
        {absences ? (
          <AbsenceReviewPanel
            classId={lesson.classId}
            lessonId={lesson.id}
            onChanged={() => void reloadRecords()}
          />
        ) : null}
      </TeachingSheet>

      <AlertDialog
        open={confirm}
        onOpenChange={(open) => {
          if (!open && !saving) setConfirm(false);
        }}
      >
        <AlertDialogContent
          finalFocus={() => saveButton.current ?? heading.current}
          className="motion-reduce:animate-none [&_button]:min-h-11"
        >
          <AlertDialogHeader>
            <AlertDialogTitle>{t("teachSaveAttendance")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("teachSaveAttendanceNotice")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={saving}>
              {t("actionCancel")}
            </AlertDialogCancel>
            <AlertDialogAction
              variant="outline"
              disabled={!canSave || saving}
              onClick={async () => {
                if (saveLock.current) return;
                saveLock.current = true;
                setSavingConfirmed(true);
                try {
                  if (
                    await editing.saveLesson(column, matrix.rows, lessonIndex, {
                      classStatus,
                    })
                  )
                    setConfirm(false);
                } finally {
                  saveLock.current = false;
                  setSavingConfirmed(false);
                }
              }}
            >
              {t(saving ? "teachSavingAttendance" : "teachSaveAttendance")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
