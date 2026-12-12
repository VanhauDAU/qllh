import {
  programEffectiveVisible,
  programLessonState,
  type ProgramLessonState,
} from "@qllh/domain/client";
import type { ProgramLesson } from "../types";

/** Nhãn trạng thái công bố của một buổi ở danh sách (thiết kế 3.3). */
export function lessonState(
  lesson: Pick<ProgramLesson, "status" | "publishedAt" | "publication">,
): ProgramLessonState {
  return programLessonState({
    lesson,
    visibility: lesson.publication.visibility,
    hasPending: lesson.publication.pending !== null,
    hasUnpublishedChanges: lesson.publication.hasUnpublishedChanges,
  });
}

export const lessonFilters = [
  "ALL",
  "NO_PLAN",
  "UNPUBLISHED",
  "SCHEDULED",
  "PUBLISHED",
  "CHANGED",
  "HIDDEN",
  "ISSUE",
] as const;
export type LessonFilter = (typeof lessonFilters)[number];
export const lessonTimes = ["ALL", "UPCOMING", "PAST"] as const;
export type LessonTime = (typeof lessonTimes)[number];

const isOpen = (lesson: ProgramLesson) =>
  programEffectiveVisible(lesson.publication.visibility, lesson);

function matches(lesson: ProgramLesson, filter: LessonFilter) {
  if (filter === "ALL") return true;
  // Buổi đã hủy không thuộc nhóm nào ngoài "Tất cả" và "lịch bị hủy".
  if (filter === "ISSUE") return lesson.publication.issue !== null;
  if (lesson.status === "CANCELLED") return false;
  switch (filter) {
    case "NO_PLAN":
      return lesson.plan === null;
    case "UNPUBLISHED":
      return (
        lesson.publication.visibility === "NEVER" && !lesson.publication.pending
      );
    case "SCHEDULED":
      return lesson.publication.pending !== null;
    case "PUBLISHED":
      return isOpen(lesson);
    case "CHANGED":
      return isOpen(lesson) && lesson.publication.hasUnpublishedChanges;
    case "HIDDEN":
      return lesson.publication.visibility === "HIDDEN";
  }
}

const fold = (value: string) =>
  value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/đ/gi, "d")
    .toLowerCase();

/** Lọc danh sách buổi; tìm không phân biệt dấu theo mã, tên buổi, tên bài. */
export function filterLessons(
  lessons: readonly ProgramLesson[],
  query: { text: string; filter: LessonFilter; time: LessonTime },
  now: number,
) {
  const text = fold(query.text.trim());
  return lessons.filter(
    (lesson) =>
      matches(lesson, query.filter) &&
      (query.time === "ALL" ||
        Date.parse(lesson.endsAt) > now === (query.time === "UPCOMING")) &&
      (!text ||
        fold(
          [lesson.code, lesson.title, lesson.plan?.title].join(" "),
        ).includes(text)),
  );
}

/**
 * Bốn con số đầu trang. Các nhóm có thể giao nhau (một buổi đang mở vẫn có thể
 * có lịch cập nhật) nên không cộng thành tổng.
 */
export function programCounts(lessons: readonly ProgramLesson[]) {
  const live = lessons.filter((lesson) => lesson.status !== "CANCELLED");
  return {
    total: live.length,
    written: live.filter((lesson) => lesson.plan).length,
    open: live.filter(isOpen).length,
    scheduled: live.filter((lesson) => lesson.publication.pending).length,
    closed: live.filter(
      (lesson) =>
        lesson.status !== "DRAFT" && lesson.publishedAt && !isOpen(lesson),
    ).length,
  };
}
