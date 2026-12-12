"use client";

import { useTranslations } from "next-intl";
import { FileClock, MessageSquare } from "lucide-react";
import { feedbackState } from "@qllh/domain/client";
import { Button } from "@qllh/ui/components/button";
import { cn } from "@qllh/ui/lib/utils";
import { BlobAvatar } from "@/components/blob-avatar";
import { AttendanceRow } from "@/features/m03/attendance/grid/attendance-row";
import type {
  GridCell,
  GridLesson,
  GridRow,
} from "@/features/m03/attendance/grid/grid-logic";
import type { useAttendanceEditing } from "@/features/m03/attendance/grid/use-attendance-editing";
import {
  FeedbackStateBadge,
  RATING_STYLE,
  RatingPicker,
  ratingPatch,
} from "@/features/m04/feedback/rating";
import type { BoardStudent } from "@/features/m04/feedback/types";
import type { useFeedbackDrafts } from "@/features/m04/feedback/use-feedback-drafts";

export function StudentRosterRow({
  row,
  cell,
  lesson,
  classId,
  editing,
  student,
  drafts,
  attendanceEditable,
  feedbackEditable,
  feedbackLoading,
  onOpenFeedback,
}: {
  row: GridRow;
  cell: GridCell;
  lesson: GridLesson;
  classId: string;
  editing: ReturnType<typeof useAttendanceEditing>;
  student: BoardStudent | undefined;
  drafts: ReturnType<typeof useFeedbackDrafts>;
  attendanceEditable: boolean;
  feedbackEditable: boolean;
  feedbackLoading: boolean;
  onOpenFeedback: (id: string, button: HTMLButtonElement) => void;
}) {
  const t = useTranslations();
  const content = student ? drafts.contentFor(student) : null;
  const state =
    student && content ? feedbackState(content, student.feedback.sent) : null;
  const RatingIcon = content?.rating ? RATING_STYLE[content.rating].icon : null;
  return (
    <li className="grid min-w-0 gap-2 py-3">
      <div className="flex min-w-0 items-center gap-2">
        <BlobAvatar seed={row.studentName} className="size-10 shrink-0" />
        <div className="min-w-0 flex-1">
          <p className="text-sm leading-tight font-semibold [overflow-wrap:anywhere]">
            {row.studentName}
          </p>
          {cell.absence ? (
            <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
              <FileClock aria-hidden className="size-3 shrink-0" />
              {t(
                cell.absence.status === "PENDING"
                  ? "m03GridLegendPendingAbsence"
                  : "m03AttendanceAbsenceApproved",
              )}
            </span>
          ) : null}
        </div>
        {student && state ? (
          <Button
            variant="outline"
            className="min-h-11 shrink-0 gap-1.5 rounded-full px-3 text-xs"
            aria-label={t("teachOpenFeedback", {
              name: row.studentName,
            })}
            aria-describedby={`teach-feedback-state-${row.membershipId}`}
            onClick={(event) =>
              onOpenFeedback(row.membershipId, event.currentTarget)
            }
          >
            {RatingIcon ? (
              <RatingIcon className="size-5" />
            ) : (
              <MessageSquare aria-hidden className="text-muted-foreground" />
            )}
            {t("navLessonFeedback")}
            <FeedbackStateBadge
              state={state}
              compact
              descriptionId={`teach-feedback-state-${row.membershipId}`}
            />
          </Button>
        ) : feedbackLoading ? (
          <span aria-hidden className="h-11 w-24 shrink-0" />
        ) : null}
      </div>
      <div
        className={cn(
          "flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1",
          // Chưa tới giờ và chưa có gì để xem: không chừa dòng trống.
          lesson.state !== "open" &&
            !cell.status &&
            !content?.rating &&
            "hidden",
        )}
      >
        <div className="min-w-0 flex-[1_1_15rem]">
          <AttendanceRow
            classId={classId}
            studentName={row.studentName}
            membershipId={row.membershipId}
            lesson={lesson}
            cell={cell}
            editing={editing}
            editable={attendanceEditable}
            compact
          />
        </div>
        {student && content && (feedbackEditable || content.rating) ? (
          <div className="hidden lg:block">
            <RatingPicker
              compact
              label={t("teachStudentRating", {
                name: row.studentName,
              })}
              value={content.rating}
              disabled={!feedbackEditable}
              onChange={(rating) =>
                drafts.update(student, ratingPatch(content.rating, rating))
              }
            />
          </div>
        ) : null}
      </div>
    </li>
  );
}
