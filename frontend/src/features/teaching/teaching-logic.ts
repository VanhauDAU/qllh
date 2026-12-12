import { classAllows, lessonOpenForRecords } from "@qllh/domain/client";
import {
  effectiveMark,
  type Entry,
  type GridRow,
} from "@/features/m03/attendance/grid/grid-logic";
import type { Mark } from "@/features/m03/attendance/status";
import type { TeacherLesson } from "@/features/m03/schedule/schedule-parts";

const MINUTE = 60_000;
type LessonClock = Pick<TeacherLesson, "status" | "startsAt" | "endsAt">;

/** Chỉ đếm phút trong vòng một giờ quanh buổi; xa hơn thì số phút không còn dễ đọc. */
const COUNTDOWN_WINDOW = 60 * MINUTE;

export function lessonCountdown(lesson: LessonClock, now: number) {
  if (lesson.status !== "SCHEDULED") return null;
  const start = Date.parse(lesson.startsAt);
  const end = Date.parse(lesson.endsAt);
  if (now < start - COUNTDOWN_WINDOW) return null;
  if (now < start)
    return {
      key: "teachStartsIn",
      count: Math.ceil((start - now) / MINUTE),
    } as const;
  if (now < end)
    return {
      key: "teachTimeLeft",
      count: Math.ceil((end - now) / MINUTE),
    } as const;
  if (now > end + COUNTDOWN_WINDOW)
    return { key: "teachNotMarked", count: 0 } as const;
  return {
    key: "teachOvertime",
    count: Math.floor((now - end) / MINUTE),
  } as const;
}

export function teachingActions(
  lesson: LessonClock & Pick<TeacherLesson, "meetingUrl" | "mode">,
  classStatus: string,
  now: number,
) {
  const roomOpen =
    lesson.mode === "ONLINE" &&
    Boolean(lesson.meetingUrl) &&
    lesson.status === "SCHEDULED" &&
    now >= Date.parse(lesson.startsAt) - 30 * MINUTE &&
    now < Date.parse(lesson.endsAt);
  const canChangeSchedule = classAllows("program", classStatus);
  const canPublish = classStatus === "ACTIVE";
  const primary =
    lesson.status === "DRAFT" && canPublish
      ? "publish"
      : lesson.status === "CANCELLED" && canChangeSchedule
        ? "makeup"
        : lesson.status === "SCHEDULED" &&
            canChangeSchedule &&
            lessonOpenForRecords(lesson, new Date(now))
          ? "complete"
          : roomOpen
            ? "room"
            : null;
  return { primary, roomOpen, canChangeSchedule, canPublish } as const;
}

export function attendanceCounts(
  rows: readonly Pick<GridRow, "membershipId" | "cells">[],
  lessonIndex: number,
  draft: Readonly<Record<string, Entry>>,
  { unsavedOnly = false }: { unsavedOnly?: boolean } = {},
) {
  const counts: Record<Mark, number> = {
    PRESENT: 0,
    LATE: 0,
    EXCUSED_ABSENCE: 0,
    UNEXCUSED_ABSENCE: 0,
  };
  for (const row of rows) {
    const cell = row.cells[lessonIndex];
    if (cell?.eligible && (!unsavedOnly || !cell.status))
      counts[effectiveMark(cell, draft[row.membershipId]).mark]++;
  }
  return counts;
}

export function timedPlanSteps<
  T extends { minutes: number; title: string; note: string },
>(steps: readonly T[], startsAt: string) {
  let start = Date.parse(startsAt);
  return steps.flatMap((step, index) => {
    if (!step.title.trim() && !step.note.trim()) return [];
    const end = start + step.minutes * MINUTE;
    const timed = { ...step, index, start, end };
    start = end;
    return [timed];
  });
}

export function matchesStudentName(
  name: string,
  search: string,
  locale: string,
) {
  const normalize = (value: string) =>
    value
      .toLocaleLowerCase(locale)
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .replaceAll("đ", "d");
  return normalize(name).includes(normalize(search.trim()));
}

export type StepChecks = Record<number, string>;

/** Một dấu chỉ còn hiệu lực nếu tiêu đề vẫn ở đúng vị trí ban đầu. */
export function keepPlanStepChecks(
  checked: StepChecks,
  steps: readonly { title: string }[],
): StepChecks {
  const entries = Object.entries(checked);
  const kept = entries.filter(
    ([index, title]) => steps[Number(index)]?.title === title,
  );
  return kept.length === entries.length ? checked : Object.fromEntries(kept);
}
