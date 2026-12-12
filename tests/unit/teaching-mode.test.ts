import { describe, expect, it } from "vitest";
import type { GridCell } from "../../frontend/src/features/m03/attendance/grid/grid-logic";
import { isActiveHref } from "../../frontend/src/features/portals/navigation";
import {
  isLessonPage,
  lessonHref,
} from "../../frontend/src/features/teaching/links";
import {
  attendanceCounts,
  lessonCountdown,
  matchesStudentName,
  teachingActions,
  timedPlanSteps,
} from "../../frontend/src/features/teaching/teaching-logic";

const lesson = {
  status: "SCHEDULED" as const,
  mode: "ONLINE" as const,
  meetingUrl: "https://example.test/room",
  startsAt: "2026-12-12T11:00:00Z",
  endsAt: "2026-12-12T12:00:00Z",
};
const start = Date.parse(lesson.startsAt);
const end = Date.parse(lesson.endsAt);
const minute = 60_000;

describe("links to teaching mode", () => {
  it("encodes the lesson ID and matches only the lesson route", () => {
    const href = lessonHref("buổi/1?#");
    expect(href).toBe("/giaovien/buoi-hoc/bu%E1%BB%95i%2F1%3F%23");
    expect(isLessonPage(href, "buổi/1?#")).toBe(true);
    expect(isLessonPage(href, "another")).toBe(false);
    expect(isLessonPage(href)).toBe(true);
    expect(isLessonPage(`${href}/edit`)).toBe(false);
    expect(isLessonPage("/giaovien/buoi-hoc/")).toBe(false);
    expect(isLessonPage("/hocvien/buoi-hoc/one")).toBe(false);
    expect(isActiveHref(href, "/giaovien/lich-day")).toBe(true);
  });
});

describe("teaching mode", () => {
  it("uses the online room window and prioritizes finishing once class starts", () => {
    expect(
      teachingActions(lesson, "ACTIVE", start - 31 * minute).primary,
    ).toBeNull();
    expect(teachingActions(lesson, "ACTIVE", start - 30 * minute).primary).toBe(
      "room",
    );
    expect(teachingActions(lesson, "ACTIVE", start)).toMatchObject({
      primary: "complete",
      roomOpen: true,
    });
    expect(teachingActions(lesson, "ACTIVE", end)).toMatchObject({
      primary: "complete",
      roomOpen: false,
    });
    expect(
      teachingActions({ ...lesson, meetingUrl: null }, "ACTIVE", start - minute)
        .primary,
    ).toBeNull();
    expect(
      teachingActions({ ...lesson, status: "COMPLETED" }, "ACTIVE", start)
        .primary,
    ).toBeNull();
  });

  it("only offers schedule changes where permitted", () => {
    expect(
      teachingActions({ ...lesson, status: "DRAFT" }, "ACTIVE", start).primary,
    ).toBe("publish");
    expect(
      teachingActions({ ...lesson, status: "DRAFT" }, "DRAFT", start).primary,
    ).toBeNull();
    expect(
      teachingActions({ ...lesson, status: "CANCELLED" }, "ACTIVE", start)
        .primary,
    ).toBe("makeup");
    expect(
      teachingActions({ ...lesson, status: "CANCELLED" }, "ARCHIVED", start)
        .primary,
    ).toBeNull();
    expect(teachingActions(lesson, "COMPLETED", end).primary).toBeNull();
  });

  it("changes countdown at the start and end boundaries", () => {
    expect(lessonCountdown(lesson, start - 1)).toEqual({
      key: "teachStartsIn",
      count: 1,
    });
    expect(lessonCountdown(lesson, start)).toEqual({
      key: "teachTimeLeft",
      count: 60,
    });
    expect(lessonCountdown(lesson, end + 5 * minute)).toEqual({
      key: "teachOvertime",
      count: 5,
    });
    expect(lessonCountdown({ ...lesson, status: "CANCELLED" }, end)).toBeNull();
  });

  it("stops counting minutes more than an hour away from the lesson", () => {
    expect(lessonCountdown(lesson, start - 60 * minute)).toEqual({
      key: "teachStartsIn",
      count: 60,
    });
    expect(lessonCountdown(lesson, start - 61 * minute)).toBeNull();
    expect(lessonCountdown(lesson, end + 60 * minute)).toMatchObject({
      key: "teachOvertime",
      count: 60,
    });
    expect(lessonCountdown(lesson, end + 61 * minute)).toMatchObject({
      key: "teachNotMarked",
    });
  });

  it("counts effective marks only for the selected lesson's eligible students", () => {
    const cell: GridCell = {
      lessonId: "lesson",
      eligible: true,
      status: null,
      attendanceId: null,
      absence: null,
      pending: true,
      ineligibleReason: null,
      studentNote: null,
      lateMinutes: null,
      earlyLeaveMinutes: null,
      historical: false,
    };
    const rows = [
      { membershipId: "one", cells: [cell] },
      {
        membershipId: "two",
        cells: [
          {
            ...cell,
            absence: { status: "APPROVED" as const, needsReconfirm: false },
          },
        ],
      },
      { membershipId: "three", cells: [{ ...cell, status: "LATE" as const }] },
      { membershipId: "four", cells: [{ ...cell, eligible: false }] },
      { membershipId: "five", cells: [cell] },
    ];
    const draft = {
      five: {
        membershipId: "five",
        status: "UNEXCUSED_ABSENCE" as const,
        lateMinutes: null,
        studentNote: null,
      },
    };
    expect(attendanceCounts(rows, 0, draft)).toEqual({
      PRESENT: 1,
      LATE: 1,
      EXCUSED_ABSENCE: 1,
      UNEXCUSED_ABSENCE: 1,
    });
    expect(Object.values(attendanceCounts(rows, -1, draft))).toEqual([
      0, 0, 0, 0,
    ]);
  });

  it("adds plan minutes across skipped and untimed steps", () => {
    const steps = timedPlanSteps(
      [
        { title: "Warm up", note: "", minutes: 5 },
        { title: " ", note: "", minutes: 99 },
        { title: "", note: "Check homework", minutes: 0 },
        { title: "Practice", note: "", minutes: 15 },
      ],
      lesson.startsAt,
    );
    expect(steps.map(({ index, start, end }) => [index, start, end])).toEqual([
      [0, start, start + 5 * minute],
      [2, start + 5 * minute, start + 5 * minute],
      [3, start + 5 * minute, start + 20 * minute],
    ]);
  });

  it("finds Vietnamese names without accents and preserves Chinese text", () => {
    expect(matchesStudentName("Đặng Thảo", "dang thao", "vi")).toBe(true);
    expect(matchesStudentName("王晓明", "晓明", "zh-CN")).toBe(true);
    expect(matchesStudentName("Đặng Thảo", "nguyen", "vi")).toBe(false);
  });
});
