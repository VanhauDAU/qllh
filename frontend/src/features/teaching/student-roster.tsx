"use client";

import { useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  CalendarX2,
  ClipboardCheck,
  FileClock,
  LoaderCircle,
  Search,
  UsersRound,
} from "lucide-react";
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
import { AbsenceReviewPanel } from "@/features/m03/attendance/teacher-absences";
import {
  useLessonTime,
  type TeacherLesson,
} from "@/features/m03/schedule/schedule-parts";
import type { FeedbackBoard } from "@/features/m04/feedback/types";
import type { useFeedbackDrafts } from "@/features/m04/feedback/use-feedback-drafts";
import type { useSendLessonFeedback } from "@/features/m04/feedback/use-send-lesson-feedback";
import { attendanceCounts, matchesStudentName } from "./teaching-logic";
import {
  StudentFeedbackSheet,
  useFeedbackSheet,
} from "./student-feedback-sheet";
import { StudentRosterRow } from "./student-roster-row";
import { TeachingSheet } from "./teaching-sheet";
import { AttendanceTiles } from "./attendance-tiles";
import {
  SectionFailure,
  SectionLoading,
  teachingCard,
} from "./teaching-section-state";

function RosterNotice({
  icon: Icon,
  children,
}: {
  icon: typeof UsersRound;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        teachingCard,
        "flex flex-col items-center gap-3 py-10 text-center",
      )}
    >
      <span className="flex size-12 items-center justify-center rounded-full bg-accent text-accent-foreground">
        <Icon aria-hidden className="size-6" />
      </span>
      <p className="max-w-sm text-sm wrap-break-word text-muted-foreground">
        {children}
      </p>
    </div>
  );
}

export function StudentRoster({
  lesson,
  classStatus,
  matrix,
  board,
  editing,
  drafts,
  flow,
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
  flow: ReturnType<typeof useSendLessonFeedback>;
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

  if (lesson.status === "DRAFT")
    return (
      <RosterNotice icon={UsersRound}>{t("teachDraftRoster")}</RosterNotice>
    );
  if (lesson.status === "CANCELLED")
    return (
      <RosterNotice icon={CalendarX2}>
        {lesson.cancelReason || t("m03LessonCancelled")}
      </RosterNotice>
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
    <section
      className={cn(teachingCard, "space-y-3")}
      aria-labelledby="teach-roster-title"
    >
      <div className="flex min-w-0 items-center justify-between gap-3">
        <div>
          <h2
            ref={heading}
            id="teach-roster-title"
            tabIndex={-1}
            className="text-base font-semibold"
          >
            {t("navStudents")}
            {rows.length ? (
              <span
                aria-hidden
                className="ml-1.5 font-normal text-muted-foreground tabular-nums"
              >
                {rows.length}
              </span>
            ) : null}
          </h2>
          {status ? (
            <p className="text-xs text-muted-foreground">{status}</p>
          ) : null}
        </div>
        {(attendanceOpen && summary.ready) || saving ? (
          <Button
            ref={saveButton}
            variant="secondary"
            className="min-h-11 shrink-0 rounded-xl"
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
        <AttendanceTiles counts={counts} label={t("m04FbAttendance")} />
      ) : null}
      {column.pendingAbsences > 0 && recordsAllowed ? (
        <Button
          ref={absenceButton}
          variant="outline"
          className="h-auto min-h-11 w-full justify-start rounded-xl border-amber-500/50 bg-amber-500/10 text-left whitespace-normal text-amber-800 hover:bg-amber-500/15 hover:text-amber-800 dark:text-amber-300 dark:hover:text-amber-300"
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
        <div className="relative">
          <Search
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            value={search}
            className="min-h-11 rounded-xl bg-muted/50 pl-9"
            type="search"
            aria-label={t("teachSearchStudent")}
            placeholder={t("teachSearchStudent")}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
      ) : null}
      {filtered.length ? (
        <ul className="-mb-2 divide-y">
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
