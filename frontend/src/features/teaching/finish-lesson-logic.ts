import { feedbackSendable, feedbackState } from "@qllh/domain/client";
import {
  columnSummary,
  type GridMatrix,
} from "@/features/m03/attendance/grid/grid-logic";
import type { TeacherLesson } from "@/features/m03/schedule/schedule-parts";
import type {
  BoardStudent,
  FeedbackBoard,
  FeedbackContent,
} from "@/features/m04/feedback/types";
import type { ApiResult } from "@/lib/api-client";

export const FINISH_STEPS = [
  "flush",
  "attendance",
  "feedback",
  "complete",
] as const;
export type FinishStep = (typeof FINISH_STEPS)[number];
export type FinishStepState =
  | { status: "running" | "done" | "skipped" }
  | { status: "error"; code: string };

export type FinishLessonDetail = {
  lesson: TeacherLesson;
  classroom: { id: string; name: string; code: string; status: string } | null;
};

export function feedbackForFinish(
  students: readonly BoardStudent[],
  contentFor: (student: BoardStudent) => FeedbackContent,
) {
  const ids: string[] = [];
  let missing = 0;
  for (const student of students) {
    if (!student.eligible) continue;
    const content = contentFor(student);
    if (!student.feedback.sent && !content.rating) missing++;
    if (
      feedbackSendable(
        feedbackState(content, student.feedback.sent),
        content.rating,
      )
    )
      ids.push(student.membershipId);
  }
  return { ids, missing };
}

export function finishColumn(matrix: GridMatrix | undefined, lessonId: string) {
  const index = matrix?.lessons.findIndex((item) => item.id === lessonId) ?? -1;
  const column = matrix?.lessons[index];
  if (!matrix || !column) return null;
  return { index, column, ...columnSummary(column, matrix.rows, index, {}) };
}

export function finishSteps({
  eligible,
  unsynced,
  needsAttendance,
  feedbackIds,
}: {
  eligible: number;
  unsynced: boolean;
  needsAttendance: boolean;
  feedbackIds: readonly string[];
}): readonly FinishStep[] {
  return [
    ...(eligible && unsynced ? ["flush" as const] : []),
    ...(eligible && needsAttendance ? ["attendance" as const] : []),
    ...(eligible && feedbackIds.length ? ["feedback" as const] : []),
    "complete",
  ];
}

export function needsFinishReason(endsAt: string, now: number) {
  return now < Date.parse(endsAt);
}

export function finishBlock({
  attendanceConflict,
  feedbackConflict,
  early,
  reason,
}: {
  attendanceConflict: boolean;
  feedbackConflict: boolean;
  early: boolean;
  reason: string;
}) {
  if (attendanceConflict) return "FINISH_ATTENDANCE_CONFLICT";
  if (feedbackConflict) return "FINISH_FEEDBACK_CONFLICT";
  if (early && !reason.trim()) return "EARLY_NEEDS_REASON";
  return null;
}

type Records = { matrix: GridMatrix; board: FeedbackBoard };
type Operations = {
  readLesson: () => Promise<FinishLessonDetail>;
  readRecords: () => Promise<Records>;
  flush: () => Promise<boolean>;
  save: (
    matrix: GridMatrix,
    column: NonNullable<ReturnType<typeof finishColumn>>,
  ) => Promise<boolean>;
  send: (ids: string[]) => Promise<ApiResult>;
  complete: (lesson: TeacherLesson, reason: string) => Promise<ApiResult>;
  failureCode: (error: unknown) => string;
};

/** Chạy một lần xác nhận. Mỗi lần thử lại bắt đầu từ kết quả hiện có trên máy chủ. */
export async function runFinishLesson(
  ops: Operations,
  {
    requestedIds,
    reason,
    attendanceConflict,
    feedbackConflict,
    unsynced,
    now,
  }: {
    requestedIds: readonly string[];
    reason: string;
    attendanceConflict: (matrix: GridMatrix) => boolean;
    feedbackConflict: boolean;
    unsynced: boolean;
    now: () => number;
  },
  update: (step: FinishStep, state: FinishStepState) => void,
) {
  let step: FinishStep = "complete";
  const fail = (code: string) => {
    update(step, { status: "error", code });
    return false;
  };
  const done = (finished: FinishStep) => update(finished, { status: "done" });
  const skip = (skipped: FinishStep) => update(skipped, { status: "skipped" });
  try {
    const initial = await ops.readLesson();
    if (initial.lesson.status === "COMPLETED") {
      done("complete");
      return true;
    }
    if (
      initial.lesson.status !== "SCHEDULED" ||
      initial.classroom?.status !== "ACTIVE"
    )
      return fail("FINISH_NOT_AVAILABLE");
    step = "flush";
    let records = await ops.readRecords();
    const confirmed = new Set(requestedIds);
    const pending = () =>
      feedbackForFinish(
        records.board.students,
        (student) => student.feedback,
      ).ids.filter((id) => confirmed.has(id));
    let roster = finishColumn(records.matrix, initial.lesson.id);
    if (!roster || roster.column.state !== "open" || !records.board.lesson.open)
      return fail("FINISH_NOT_AVAILABLE");
    const block = finishBlock({
      attendanceConflict: attendanceConflict(records.matrix),
      feedbackConflict,
      early: needsFinishReason(initial.lesson.endsAt, now()),
      reason,
    });
    if (block) {
      if (block === "EARLY_NEEDS_REASON") step = "complete";
      return fail(block);
    }

    const remaining = () =>
      finishSteps({
        eligible: roster?.eligible ?? 0,
        unsynced,
        needsAttendance: Boolean(roster?.ready),
        feedbackIds: pending(),
      });
    if (remaining().includes("flush")) {
      update(step, { status: "running" });
      if (!(await ops.flush())) return fail("FINISH_FLUSH_FAILED");
      done(step);
      step = "attendance";
      records = await ops.readRecords();
      roster = finishColumn(records.matrix, initial.lesson.id);
      if (
        !roster ||
        roster.column.state !== "open" ||
        !records.board.lesson.open
      )
        return fail("FINISH_NOT_AVAILABLE");
    } else skip(step);

    step = "attendance";
    if (remaining().includes(step)) {
      update(step, { status: "running" });
      if (!(await ops.save(records.matrix, roster)))
        return fail("FINISH_ATTENDANCE_FAILED");
      done(step);
    } else if (roster.eligible) done(step);
    else skip(step);

    step = "feedback";
    if (remaining().includes(step)) {
      update(step, { status: "running" });
      const result = await ops.send(pending());
      if (!result.ok) return fail(result.code);
      done(step);
    } else skip(step);

    step = "complete";
    update(step, { status: "running" });
    const latest = await ops.readLesson();
    if (latest.lesson.status !== "COMPLETED") {
      if (
        latest.lesson.status !== "SCHEDULED" ||
        latest.classroom?.status !== "ACTIVE"
      )
        return fail("FINISH_NOT_AVAILABLE");
      if (needsFinishReason(latest.lesson.endsAt, now()) && !reason.trim())
        return fail("EARLY_NEEDS_REASON");
      const result = await ops.complete(latest.lesson, reason.trim());
      if (!result.ok) {
        const stale =
          result.code === "LESSON_STATE_INVALID" &&
          result.details?.reason === "STALE_VERSION";
        if (stale) {
          if ((await ops.readLesson()).lesson.status !== "COMPLETED")
            return fail("FINISH_LESSON_CHANGED");
        } else {
          return fail(
            result.details?.reason === "EARLY_NEEDS_REASON"
              ? "EARLY_NEEDS_REASON"
              : result.code,
          );
        }
      }
    }
    done(step);
    return true;
  } catch (error) {
    return fail(ops.failureCode(error));
  }
}
