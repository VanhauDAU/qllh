import { describe, expect, it } from "vitest";
import {
  expandRecurrence,
  instantToLocal,
  lessonCreateSchema,
  meetingUrlSchema,
  resolveLessonTime,
  ruleFromPlannedSchedule,
  type RecurrenceRule,
} from "@qllh/domain";
import { buildIcs, type MemberLesson } from "@qllh/services";

const rule = (overrides: Partial<RecurrenceRule> = {}): RecurrenceRule => ({
  schemaVersion: 1,
  intervalWeeks: 1,
  slots: [{ weekday: 1, startLocal: "19:00", durationMin: 90 }],
  end: { count: 3 },
  skipHolidays: true,
  exclusions: [],
  dstChoices: {},
  ...overrides,
});

const expand = (
  value: RecurrenceRule,
  localStartDate: string,
  timezone = "Asia/Ho_Chi_Minh",
  holidays: string[] = [],
) =>
  expandRecurrence({
    rule: value,
    timezone,
    localStartDate,
    holidays: new Set(holidays),
    maxRows: 100,
    lastDate: "2030-12-31",
  });

describe("expandRecurrence (mục 8.3)", () => {
  it("starts on the first matching weekday and keeps the local time", () => {
    // 2027-01-06 là thứ Tư → thứ Hai đầu tiên là 11/01.
    const { rows } = expand(rule(), "2027-01-06");
    expect(rows.map((row) => row.localDate)).toEqual([
      "2027-01-11",
      "2027-01-18",
      "2027-01-25",
    ]);
    expect(rows[0]!.startsAt!.toISOString()).toBe("2027-01-11T12:00:00.000Z");
    expect(rows[0]!.endLocal).toBe("20:30");
  });

  it("does not count holidays, exclusions or skipped DST gaps", () => {
    const { rows } = expand(
      rule({ exclusions: ["2027-01-18"] }),
      "2027-01-11",
      "Asia/Ho_Chi_Minh",
      ["2027-01-25"],
    );
    expect(rows.map((row) => [row.localDate, row.status])).toEqual([
      ["2027-01-11", "OK"],
      ["2027-01-25", "HOLIDAY_SKIPPED"],
      ["2027-02-01", "OK"],
      ["2027-02-08", "OK"],
    ]);
  });

  it("honours intervalWeeks, multiple slots and untilDate", () => {
    const { rows } = expand(
      rule({
        intervalWeeks: 2,
        slots: [
          { weekday: 1, startLocal: "19:00", durationMin: 60 },
          { weekday: 4, startLocal: "08:00", durationMin: 45 },
        ],
        end: { untilDate: "2027-02-04" },
      }),
      "2027-01-11",
    );
    expect(rows.map((row) => row.localDate)).toEqual([
      "2027-01-11",
      "2027-01-14",
      "2027-01-25",
      "2027-01-28",
    ]);
  });

  it("flags DST gaps/overlaps until the teacher chooses (SCHEDULE-017)", () => {
    const gap = expand(
      rule({ slots: [{ weekday: 0, startLocal: "02:30", durationMin: 60 }] }),
      "2027-03-07",
      "America/New_York",
    );
    expect(gap.rows[1]).toMatchObject({
      localDate: "2027-03-14",
      status: "DST_CHOICE_REQUIRED",
      dst: "GAP",
    });
    const skipped = expand(
      rule({
        slots: [{ weekday: 0, startLocal: "02:30", durationMin: 60 }],
        dstChoices: { "2027-03-14 02:30": "SKIP" },
      }),
      "2027-03-07",
      "America/New_York",
    );
    expect(skipped.rows.map((row) => row.status)).toEqual([
      "OK",
      "DST_SKIPPED",
      "OK",
      "OK",
    ]);
    const overlap = expand(
      rule({
        slots: [{ weekday: 0, startLocal: "01:30", durationMin: 60 }],
        dstChoices: { "2027-11-07 01:30": "LATER" },
      }),
      "2027-11-07",
      "America/New_York",
    );
    expect(overlap.rows[0]!.startsAt!.toISOString()).toBe(
      "2027-11-07T06:30:00.000Z",
    );
  });

  it("stops one row past the batch limit", () => {
    const result = expandRecurrence({
      rule: rule({ end: { count: 50 } }),
      timezone: "Asia/Ho_Chi_Minh",
      localStartDate: "2027-01-11",
      holidays: new Set(),
      maxRows: 10,
      lastDate: "2030-12-31",
    });
    expect(result.truncated).toBe(true);
    expect(result.rows).toHaveLength(11);
  });
});

describe("lesson time helpers", () => {
  it("computes end across midnight in local time", () => {
    const time = resolveLessonTime({
      localDate: "2027-01-11",
      startLocal: "23:30",
      durationMin: 60,
      timezone: "Asia/Ho_Chi_Minh",
    });
    expect(time).toMatchObject({ ok: true, endLocal: "00:30" });
  });

  it("builds a rule from the planned class schedule (Q10)", () => {
    const planned = ruleFromPlannedSchedule({
      plannedWeekdays: [1, 3],
      plannedStartTime: "18:00",
      plannedEndTime: "19:30",
      plannedSessions: 12,
      expectedStart: "2027-01-04",
      expectedEnd: null,
    });
    expect(planned?.rule.slots).toEqual([
      { weekday: 1, startLocal: "18:00", durationMin: 90 },
      { weekday: 3, startLocal: "18:00", durationMin: 90 },
    ]);
    expect(planned?.rule.end).toEqual({ count: 12 });
    expect(
      ruleFromPlannedSchedule({
        plannedWeekdays: [],
        plannedStartTime: "18:00",
        plannedEndTime: "19:30",
        plannedSessions: 12,
        expectedStart: "2027-01-04",
        expectedEnd: null,
      }),
    ).toBeNull();
  });

  it("accepts only https meeting links and makeup links for makeup lessons", () => {
    expect(meetingUrlSchema.safeParse("http://x.example").success).toBe(false);
    expect(meetingUrlSchema.safeParse("https://x.example/r").success).toBe(
      true,
    );
    expect(
      lessonCreateSchema.safeParse({
        kind: "MAKEUP",
        localDate: "2027-01-11",
        startLocal: "08:00",
        durationMin: 60,
      }).success,
    ).toBe(false);
  });
});

describe("buildIcs (SCHEDULE-055)", () => {
  it("escapes text, folds long lines and never includes meeting links", () => {
    const lesson = {
      id: "lesson1",
      code: "B001",
      classId: "c1",
      classCode: "L001",
      className:
        "Lớp tiếng Trung, sơ cấp; buổi tối với một tên rất dài để phải gập dòng",
      workspaceName: "W",
      membershipId: "m1",
      membershipStatus: "ACTIVE",
      title: null,
      startsAt: new Date("2027-01-11T12:00:00Z"),
      endsAt: new Date("2027-01-11T13:30:00Z"),
      timezone: "Asia/Ho_Chi_Minh",
      mode: "IN_PERSON",
      location: "Phòng 2, tầng 3",
      hasMeetingLink: false,
      plan: null,
      kind: "REGULAR",
      status: "CANCELLED",
      cancelReason: null,
      conflict: false,
    } satisfies MemberLesson;
    const ics = buildIcs([lesson], {
      now: new Date("2027-01-01T00:00:00Z"),
      baseUrl: "https://qllh.example",
      calendarName: "Lịch học",
    });
    expect(ics).toContain("DTSTART:20270111T120000Z");
    expect(ics).toContain("STATUS:CANCELLED");
    expect(ics).toContain("LOCATION:Phòng 2\\, tầng 3");
    expect(ics).toContain("https://qllh.example/hocvien/lop-hoc/m1");
    for (const line of ics.split("\r\n"))
      expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
    expect(instantToLocal(lesson.startsAt, lesson.timezone).time).toBe("19:00");
  });
});
