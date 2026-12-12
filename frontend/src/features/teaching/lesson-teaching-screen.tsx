"use client";

import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { BookOpen, Paperclip, UsersRound, WifiOff } from "lucide-react";
import { Button, buttonVariants } from "@qllh/ui/components/button";
import { cn } from "@qllh/ui/lib/utils";
import { classAllows, lessonPlanWritable } from "@qllh/domain/client";
import { MascotLoader, MascotNotice } from "@/features/mascot";
import type { GridMatrix } from "@/features/m03/attendance/grid/grid-logic";
import { useAttendanceEditing } from "@/features/m03/attendance/grid/use-attendance-editing";
import { LessonNoteSection } from "@/features/m03/schedule/lesson-note";
import type { TeacherLesson } from "@/features/m03/schedule/schedule-parts";
import type { FeedbackBoard } from "@/features/m04/feedback/types";
import { useSendLessonFeedback } from "@/features/m04/feedback/use-send-lesson-feedback";
import { useFeedbackDrafts } from "@/features/m04/feedback/use-feedback-drafts";
import { LessonDocumentsSection } from "@/features/m04/library/lesson-documents";
import { LessonAssignmentsSection } from "@/features/m05/assignments/lesson-assignments-section";
import type { LessonPlanData } from "@/features/m04/program/types";
import { useLiveRefresh } from "@/features/realtime/use-live-refresh";
import { apiQueryKey, useApiQuery } from "@/lib/api-query";
import { PlanPanel } from "./plan-panel";
import { StudentRoster } from "./student-roster";
import { TeachingHeader } from "./teaching-header";
import { SectionFailure, teachingCard } from "./teaching-section-state";
import { FinishLessonDialog } from "./finish-lesson-dialog";
import {
  feedbackForFinish,
  finishColumn,
  type FinishLessonDetail,
} from "./finish-lesson-logic";
import { useFinishLesson, type LessonRefetch } from "./use-finish-lesson";
import { useTeachingClock } from "./use-teaching-clock";
import { attendanceCounts } from "./teaching-logic";

const sections = [
  {
    id: "students",
    label: "navStudents",
    icon: UsersRound,
    panel: "teach-students",
  },
  {
    id: "plan",
    label: "m04ProgramPlanHeading",
    icon: BookOpen,
    panel: "teach-plan",
  },
  {
    id: "materials",
    label: "teachMaterials",
    icon: Paperclip,
    panel: "teach-materials",
  },
] as const;

function listenOnline(change: () => void) {
  window.addEventListener("online", change);
  window.addEventListener("offline", change);
  return () => {
    window.removeEventListener("online", change);
    window.removeEventListener("offline", change);
  };
}

export function LessonTeachingScreen({
  lessonId,
  initialNow,
}: {
  lessonId: string;
  initialNow: number;
}) {
  const t = useTranslations();
  const online = useSyncExternalStore(
    listenOnline,
    () => navigator.onLine,
    () => true,
  );
  const query = useApiQuery<FinishLessonDetail>(
    `/api/m03/lessons/${encodeURIComponent(lessonId)}`,
    { networkMode: "always" },
  );
  const unavailable =
    query.error &&
    [
      "LESSON_NOT_FOUND",
      "NOT_FOUND",
      "VALIDATION_FAILED",
      "FORBIDDEN",
      "WORKSPACE_NOT_FOUND",
      "UNAUTHENTICATED",
      "HTTP_401",
      "HTTP_403",
      "HTTP_404",
    ].includes(query.error.code);
  if (unavailable || (query.data && !query.data.classroom)) {
    return (
      <MascotNotice
        variant="error"
        title={t("teachUnavailable")}
        action={
          <Link
            href="/giaovien/lich-day"
            className={cn(buttonVariants({ variant: "outline" }), "min-h-11")}
          >
            {t("navSchedule")}
          </Link>
        }
      />
    );
  }
  if (!query.data?.classroom) {
    return query.error || !online ? (
      <SectionFailure
        code={query.error?.code ?? "NETWORK_ERROR"}
        retry={query.refetch}
      />
    ) : (
      <MascotLoader active layout="page" className="min-h-64" />
    );
  }
  return (
    <TeachingContent
      lesson={query.data.lesson}
      classroom={query.data.classroom}
      initialNow={initialNow}
      reloadLesson={query.refetch}
      lessonError={query.error?.code}
      online={online}
    />
  );
}

function TeachingContent({
  lesson,
  classroom,
  initialNow,
  reloadLesson,
  lessonError,
  online,
}: {
  lesson: TeacherLesson;
  classroom: NonNullable<FinishLessonDetail["classroom"]>;
  initialNow: number;
  reloadLesson: LessonRefetch;
  lessonError?: string;
  online: boolean;
}) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const [section, setSection] =
    useState<(typeof sections)[number]["id"]>("students");
  const [updating, setUpdating] = useState(false);
  const [planUnsynced, setPlanUnsynced] = useState(false);
  const id = encodeURIComponent(lesson.id);
  const matrix = useApiQuery<GridMatrix>(
    `/api/m03/classes/${encodeURIComponent(classroom.id)}/attendance/matrix`,
    { networkMode: "always" },
  );
  const board = useApiQuery<FeedbackBoard>(`/api/m04/lessons/${id}/feedback`, {
    enabled: lesson.status !== "DRAFT",
    networkMode: "always",
  });
  const plan = useApiQuery<LessonPlanData>(`/api/m04/lessons/${id}/plan`);
  const reloadMatrix = matrix.refetch;
  const reloadBoard = board.refetch;
  const reloadPlan = plan.refetch;
  const reloadRecords = useCallback(
    () => Promise.all([reloadMatrix(), reloadBoard()]),
    [reloadMatrix, reloadBoard],
  );
  const currentColumn = useMemo(
    () => matrix.data?.lessons.filter((item) => item.id === lesson.id),
    [matrix.data?.lessons, lesson.id],
  );
  const editing = useAttendanceEditing(reloadMatrix, currentColumn);
  const drafts = useFeedbackDrafts(lesson.id, reloadBoard);
  const reloadAll = useCallback(
    () =>
      Promise.all([
        reloadLesson(),
        reloadRecords(),
        reloadPlan(),
        queryClient.invalidateQueries({
          queryKey: apiQueryKey(`/api/m04/lessons/${id}/documents`),
        }),
      ]),
    [reloadLesson, reloadRecords, reloadPlan, queryClient, id],
  );
  const now = useTeachingClock(
    lesson,
    initialNow,
    matrix.data?.now,
    matrix.dataUpdatedAt,
    online,
    reloadRecords,
  );
  const reloadAfterAction = async () => {
    setUpdating(true);
    try {
      await reloadAll();
    } finally {
      setUpdating(false);
    }
  };
  const roster = useMemo(
    () => finishColumn(matrix.data, lesson.id),
    [matrix.data, lesson.id],
  );
  const flow = useSendLessonFeedback({
    lessonId: lesson.id,
    lesson: roster?.column,
    matrix: matrix.data,
    lessonIndex: roster?.index ?? -1,
    drafts,
    editing,
    reloadMatrix: reloadRecords,
    reloadFeedback: reloadBoard,
  });
  const finish = useFinishLesson({
    lesson,
    now,
    online,
    matrix,
    board,
    editing,
    drafts,
    sendFeedback: flow.send,
    reloadLesson,
    onDone: reloadAfterAction,
  });
  useLiveRefresh(["schedule", "attendance", "absences", "program"], reloadAll, {
    enabled:
      !editing.hasUnsynced &&
      !drafts.hasUnsynced &&
      !planUnsynced &&
      !updating &&
      !finish.running,
  });
  const classStatus = classroom.status;
  const materialsEditable =
    classAllows("program", classStatus) &&
    lesson.status !== "CANCELLED" &&
    !updating;

  return (
    <div
      className={cn(
        "min-w-0 space-y-3 sm:space-y-4 pb-[calc(4rem+env(safe-area-inset-bottom))] md:pb-16",
        // Khay mở rộng vẫn chừa chỗ để cuộn tới dòng cuối.
        "[body:has(#m04-upload-tray-list)_&]:pb-[calc(45dvh+4rem+env(safe-area-inset-bottom))] md:[body:has(#m04-upload-tray-list)_&]:pb-[calc(60vh+3rem)]",
      )}
    >
      <TeachingHeader
        lesson={lesson}
        classroom={classroom}
        now={now}
        online={online}
        updating={updating}
        onChanged={reloadAfterAction}
        onFinish={() => finish.changeOpen(true)}
        renderFinishDialog={(finalFocus) => (
          <FinishLessonDialog
            finish={finish}
            online={online}
            finalFocus={finalFocus}
            eligible={roster?.eligible ?? 0}
            counts={
              finish.open &&
              matrix.data &&
              roster &&
              roster.saved < roster.eligible
                ? attendanceCounts(
                    matrix.data.rows,
                    roster.index,
                    editing.draftFor(roster.column),
                    { unsavedOnly: true },
                  )
                : null
            }
            feedback={
              finish.open && roster && board.data
                ? feedbackForFinish(board.data.students, drafts.contentFor)
                : null
            }
            recordsError={matrix.error?.code ?? board.error?.code}
            retryRecords={reloadRecords}
          />
        )}
      >
        <nav
          aria-label={t("teachSections")}
          className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-3 border-t bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:static md:mt-3 md:gap-1 md:rounded-2xl md:border md:bg-card md:p-1 md:shadow-xs md:backdrop-blur-none lg:hidden"
        >
          {sections.map(({ id, label, icon: Icon, panel }) => (
            <Button
              key={id}
              variant="ghost"
              aria-pressed={id === section}
              aria-controls={panel}
              onClick={() => setSection(id)}
              className={cn(
                "h-auto min-h-12 min-w-0 flex-col gap-0.5 rounded-xl px-1 py-1.5 text-center text-[11px] leading-tight whitespace-normal hover:bg-transparent motion-reduce:transition-none md:min-h-11 md:flex-row md:gap-2 md:text-sm dark:hover:bg-transparent",
                id === section
                  ? "font-semibold text-primary hover:text-primary md:bg-accent md:text-accent-foreground md:hover:bg-accent"
                  : "text-muted-foreground",
              )}
            >
              <span
                className={cn(
                  "flex h-7 w-12 items-center justify-center rounded-full md:size-auto [&_svg]:size-5 md:[&_svg]:size-4",
                  id === section && "bg-accent md:bg-transparent",
                )}
              >
                <Icon aria-hidden />
              </span>
              {t(label)}
            </Button>
          ))}
        </nav>
      </TeachingHeader>
      {!online ? (
        <p
          role="status"
          className="flex items-start gap-2 text-sm text-muted-foreground"
        >
          <WifiOff aria-hidden className="mt-0.5 size-4 shrink-0" />{" "}
          {t("teachOffline")}
        </p>
      ) : null}
      {lessonError ? (
        <SectionFailure code={lessonError} retry={reloadLesson} />
      ) : null}
      <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div
          id="teach-students"
          className={cn("min-w-0 lg:block", section !== "students" && "hidden")}
        >
          <StudentRoster
            lesson={lesson}
            classStatus={classStatus}
            matrix={matrix.data}
            board={board.data}
            editing={editing}
            drafts={drafts}
            flow={flow}
            online={online}
            updating={updating}
            matrixError={matrix.error?.code}
            boardError={board.error?.code}
            reloadRecords={reloadRecords}
            reloadBoard={reloadBoard}
          />
        </div>
        <div
          className={cn(
            "min-w-0 lg:block lg:space-y-4",
            section === "students" && "hidden",
          )}
        >
          <div
            id="teach-plan"
            className={cn("lg:block", section !== "plan" && "hidden")}
          >
            <PlanPanel
              lessonId={lesson.id}
              classId={classroom.id}
              plan={plan.data}
              error={plan.error?.code}
              reload={reloadPlan}
              onUnsynced={setPlanUnsynced}
              readOnly={
                !lessonPlanWritable(classStatus, lesson.status) || updating
              }
            />
          </div>
          <div
            id="teach-materials"
            className={cn(
              "min-w-0 space-y-3 sm:space-y-4 lg:block",
              section !== "materials" && "hidden",
            )}
          >
            <div className={teachingCard}>
              <LessonDocumentsSection
                lessonId={lesson.id}
                lessonCode={lesson.code}
                editable={materialsEditable && online}
                compact
              />
            </div>
            <div className={teachingCard}>
              <LessonAssignmentsSection
                classId={classroom.id}
                lessonId={lesson.id}
                lessonCode={lesson.code}
                editable={materialsEditable && online}
                divided={false}
              />
            </div>
            <div className={teachingCard}>
              <LessonNoteSection
                lessonId={lesson.id}
                editable={materialsEditable}
                online={online}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
