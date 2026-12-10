import { describe, expect, it } from "vitest";
import {
  caretAfterDigits,
  durationFrom,
  endTimeOf,
  feePayload,
  formatMoney,
  moneyDigits,
  normalizeUrl,
  parseDuration,
  plannedSchedule,
  scheduleDraftFrom,
  scheduleMissing,
  schedulePayload,
  sessionMinutes,
  urlProblem,
  validateClassDraft,
  type ClassDraft,
} from "../../frontend/src/features/m02/classrooms/form-logic";
import {
  EMPTY_POLICY_DRAFT,
  policyDraftFrom,
  tuitionErrors,
} from "../../frontend/src/features/m02/tuition/draft";

const draft = (patch: Partial<ClassDraft> = {}): ClassDraft => ({
  name: "HSK1 tối",
  description: "",
  capacity: "20",
  baseFee: "1800000",
  feeUnit: "COURSE",
  feePolicy: EMPTY_POLICY_DRAFT,
  mode: "ONLINE",
  location: "",
  meetingUrl: "",
  expectedStart: "2026-12-14",
  sessions: "",
  weekdays: [],
  startTime: "",
  duration: "",
  perDayTimes: false,
  dayTimes: {},
  timezone: "Asia/Ho_Chi_Minh",
  ...patch,
});

describe("M02 class form logic", () => {
  it("sends the fee policy of the selected unit only", () => {
    expect(feePayload(draft())).toEqual({
      baseFee: "1800000",
      feePolicy: { unit: "COURSE", installment: { mode: "MONTHLY" } },
    });
    expect(
      feePayload(
        draft({
          feeUnit: "MONTH",
          feePolicy: { ...EMPTY_POLICY_DRAFT, timing: "PREPAID", dueDays: "7" },
        }),
      ).feePolicy,
    ).toEqual({
      unit: "MONTH",
      timing: "PREPAID",
      period: "CLASS_START",
      dueDays: 7,
    });
  });

  it("validates prepaid lesson packages and instalment lessons", () => {
    const prepaid = { ...EMPTY_POLICY_DRAFT, timing: "PREPAID" as const };
    expect(tuitionErrors("SESSION", prepaid).packages?.key).toBe(
      "m02TuitionErr_PACKAGE_REQUIRED",
    );
    expect(
      tuitionErrors("SESSION", {
        ...prepaid,
        packages: [{ sessions: "201", discountPercent: "0", name: "" }],
      })["packages.0.sessions"],
    ).toEqual({
      key: "m02TuitionErr_OUT_OF_RANGE",
      values: { min: 1, max: 200 },
    });
    expect(
      tuitionErrors("SESSION", {
        ...prepaid,
        packages: [{ sessions: "10", discountPercent: "5", name: "" }],
      }),
    ).toEqual({});
    const byLesson = {
      ...EMPTY_POLICY_DRAFT,
      installmentMode: "BY_LESSON" as const,
    };
    expect(
      tuitionErrors("COURSE", { ...byLesson, installmentLessons: ["1", "9"] }),
    ).toEqual({});
    expect(
      tuitionErrors("COURSE", { ...byLesson, installmentLessons: ["1", "1"] })[
        "installment.lessons.1"
      ]?.key,
    ).toBe("m02TuitionErr_LESSON_ORDER");
    expect(
      validateClassDraft(draft({ feeUnit: "SESSION", feePolicy: prepaid }))
        .feePolicy?.key,
    ).toBe("m02ClassroomsErrFeePolicy");
  });

  it("round-trips a stored policy into the form", () => {
    const policy = {
      unit: "SESSION" as const,
      timing: "PREPAID" as const,
      cycle: "EVERY_N_SESSIONS" as const,
      cycleSessions: 8,
      packages: [{ sessions: 10, discountPercent: 5, name: "Gói 10" }],
      renewAtRemaining: 2,
      absence: "UNEXCUSED_CHARGED" as const,
      dueDays: null,
    };
    const form = policyDraftFrom(policy);
    expect(form.cycleSessions).toBe("8");
    expect(form.dueDays).toBe("");
    expect(
      feePayload(draft({ feeUnit: "SESSION", feePolicy: form })).feePolicy,
    ).toEqual({
      ...policy,
      cycleSessions: 8,
    });
  });

  it("keeps only digits for money and formats per locale", () => {
    expect(moneyDigits("1.800.000 ₫")).toBe("1800000");
    expect(moneyDigits("000250")).toBe("250");
    expect(moneyDigits("0")).toBe("0");
    expect(moneyDigits("9".repeat(20))).toHaveLength(15);
    expect(formatMoney("1800000", "vi")).toBe("1.800.000");
    expect(formatMoney("1800000", "en")).toBe("1,800,000");
    expect(formatMoney("999999999999999", "vi")).toBe("999.999.999.999.999");
    expect(formatMoney("", "vi")).toBe("");
  });

  it("keeps the caret after the same digit", () => {
    expect(caretAfterDigits("1.800.000", 2)).toBe(3);
    expect(caretAfterDigits("1.800.000", 7)).toBe(9);
    expect(caretAfterDigits("1.800.000", 0)).toBe(0);
  });

  it("normalizes and validates meeting links", () => {
    expect(normalizeUrl("  meet.google.com/abc-defg-hij ")).toBe(
      "https://meet.google.com/abc-defg-hij",
    );
    expect(normalizeUrl("https://zoom.us/j/1")).toBe("https://zoom.us/j/1");
    expect(urlProblem("https://meet.google.com/abc")).toBeNull();
    expect(urlProblem("http://meet.google.com/abc")).toBe("URL_HTTPS");
    expect(urlProblem("https://localhost")).toBe("URL_INVALID");
    expect(urlProblem("https://exa mple.com")).toBe("URL_INVALID");
    expect(urlProblem(`https://a.vn/${"x".repeat(2050)}`)).toBe("URL_TOO_LONG");
  });

  it("plans the end date from sessions and weekdays", () => {
    // 2026-12-14 là Thứ hai; học Thứ 2-4-6.
    expect(plannedSchedule("2026-12-14", [1, 3, 5], 1)).toEqual({
      first: "2026-12-14",
      end: "2026-12-14",
    });
    expect(plannedSchedule("2026-12-14", [1, 3, 5], 3)?.end).toBe("2026-12-18");
    expect(plannedSchedule("2026-12-14", [1, 3, 5], 4)?.end).toBe("2026-12-21");
    expect(plannedSchedule("2026-12-14", [1, 3, 5], 24)?.end).toBe(
      "2027-02-05",
    );
    // Ngày bắt đầu là Thứ ba nhưng chỉ học Thứ bảy, Chủ nhật.
    expect(plannedSchedule("2026-12-15", [6, 0], 2)).toEqual({
      first: "2026-12-19",
      end: "2026-12-20",
    });
    expect(plannedSchedule("2026-12-14", [], 10)).toBeNull();
    expect(plannedSchedule("2026-02-30", [1], 10)).toBeNull();
    expect(plannedSchedule("2026-12-14", [1], 501)).toBeNull();
  });

  it("reports field errors the same way the server schema would", () => {
    expect(validateClassDraft(draft())).toEqual({});
    const errors = validateClassDraft(
      draft({
        name: " a ",
        capacity: "0",
        meetingUrl: "http://zoom.us/j/1",
        expectedStart: "",
      }),
    );
    expect(Object.keys(errors).sort()).toEqual([
      "capacity",
      "expectedStart",
      "meetingUrl",
      "name",
    ]);
    expect(errors.meetingUrl?.key).toBe("m02ClassroomsErrHttps");
    expect(validateClassDraft(draft({ sessions: "12" }))).toEqual({});
    expect(validateClassDraft(draft({ sessions: "501" })).sessions?.key).toBe(
      "m02ClassroomsErrSessions",
    );
    expect(
      validateClassDraft(draft({ mode: "IN_PERSON", meetingUrl: "x" })),
    ).toEqual({});
  });

  it("reads free-form durations and derives the end time", () => {
    expect(parseDuration("90")).toBe(90);
    expect(parseDuration("90p")).toBe(90);
    expect(parseDuration("1h30")).toBe(90);
    expect(parseDuration("1:30")).toBe(90);
    expect(parseDuration("2h")).toBe(120);
    expect(parseDuration("1.5h")).toBe(90);
    expect(parseDuration("abc")).toBeNull();
    expect(endTimeOf("18:30", 90)).toBe("20:00");
    expect(endTimeOf("23:00", 90)).toBeNull();
    expect(durationFrom("18:30", "20:00")).toBe("90");
    expect(sessionMinutes("18:30", "20:00")).toBe(90);
    expect(sessionMinutes("20:00", "18:30")).toBeNull();
  });

  it("checks start time and duration together", () => {
    expect(
      validateClassDraft(draft({ startTime: "18:30" })).duration?.key,
    ).toBe("m02ClassroomsErrDuration");
    expect(validateClassDraft(draft({ duration: "90" })).startTime?.key).toBe(
      "m02ClassroomsErrTimeRequired",
    );
    expect(
      validateClassDraft(draft({ startTime: "18:30", duration: "10" })).duration
        ?.key,
    ).toBe("m02ClassroomsErrDuration");
    expect(
      validateClassDraft(draft({ startTime: "23:30", duration: "90" }))
        .startTime?.key,
    ).toBe("m02ClassroomsErrPastMidnight");
    expect(
      validateClassDraft(draft({ startTime: "18:30", duration: "1h30" })),
    ).toEqual({});
    expect(
      validateClassDraft(
        draft({
          weekdays: [1, 3],
          startTime: "18:30",
          duration: "90",
          perDayTimes: true,
          dayTimes: { 3: "23:00" },
        }),
      ).dayTimeErrors?.[3]?.key,
    ).toBe("m02ClassroomsErrPastMidnight");
  });

  it("builds the planned schedule payload (continuous when no sessions)", () => {
    const value = draft({
      weekdays: [1, 3, 5],
      startTime: "18:30",
      duration: "90",
      perDayTimes: true,
      dayTimes: { 1: "18:30", 3: "19:00" },
    });
    expect(scheduleMissing(value)).toEqual([]);
    expect(schedulePayload(value)).toEqual({
      timezone: "Asia/Ho_Chi_Minh",
      plannedWeekdays: [1, 3, 5],
      plannedStartTime: "18:30",
      plannedEndTime: "20:00",
      plannedDayTimes: { "3": "19:00" },
      plannedSessions: null,
      expectedStart: "2026-12-14",
      expectedEnd: null,
    });
    expect(schedulePayload({ ...value, sessions: "24" }).expectedEnd).toBe(
      "2027-02-05",
    );
    expect(scheduleMissing(draft())).toEqual([
      "weekdays",
      "startTime",
      "duration",
    ]);
    expect(
      scheduleDraftFrom({
        plannedWeekdays: [1, 3],
        plannedStartTime: "18:30",
        plannedEndTime: "20:00",
        plannedDayTimes: { "3": "19:00" },
        plannedSessions: null,
        timezone: "Asia/Ho_Chi_Minh",
      }),
    ).toMatchObject({
      duration: "90",
      perDayTimes: true,
      dayTimes: { 3: "19:00" },
      sessions: "",
    });
  });
});
