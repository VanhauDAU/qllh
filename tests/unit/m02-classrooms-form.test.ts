import { describe, expect, it } from "vitest";
import {
  caretAfterDigits,
  feePayload,
  formatMoney,
  moneyDigits,
  normalizeUrl,
  plannedSchedule,
  sessionMinutes,
  urlProblem,
  validateClassDraft,
  type ClassDraft,
} from "../../frontend/src/features/m02/classrooms/form-logic";

const draft = (patch: Partial<ClassDraft> = {}): ClassDraft => ({
  name: "HSK1 tối",
  description: "",
  capacity: "20",
  baseFee: "1800000",
  feeUnit: "COURSE",
  feePackageSessions: "",
  mode: "ONLINE",
  location: "",
  meetingUrl: "",
  expectedStart: "",
  expectedEnd: "",
  sessions: "",
  weekdays: [],
  startTime: "",
  endTime: "",
  timezone: "Asia/Ho_Chi_Minh",
  autoEnd: true,
  ...patch,
});

describe("M02 class form logic", () => {
  it("requires lessons per package only for package fees", () => {
    expect(validateClassDraft(draft()).feePackageSessions).toBeUndefined();
    expect(
      validateClassDraft(draft({ feeUnit: "PACKAGE" })).feePackageSessions,
    ).toEqual({
      key: "m02ClassroomsErrPackageSessions",
      values: { min: 1, max: 200 },
    });
    expect(
      validateClassDraft(
        draft({ feeUnit: "PACKAGE", feePackageSessions: "201" }),
      ).feePackageSessions,
    ).toBeDefined();
    expect(
      validateClassDraft(draft({ feeUnit: "PACKAGE", feePackageSessions: "8" }))
        .feePackageSessions,
    ).toBeUndefined();
    // Gói chỉ gửi số buổi khi đang chọn gói.
    expect(
      feePayload(draft({ feeUnit: "MONTH", feePackageSessions: "8" })),
    ).toEqual({
      baseFee: "1800000",
      feeUnit: "MONTH",
      feePackageSessions: null,
    });
    expect(
      feePayload(draft({ feeUnit: "PACKAGE", feePackageSessions: "8" })),
    ).toEqual({
      baseFee: "1800000",
      feeUnit: "PACKAGE",
      feePackageSessions: 8,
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
        expectedStart: "2027-01-10",
        expectedEnd: "2027-01-01",
      }),
    );
    expect(Object.keys(errors).sort()).toEqual([
      "capacity",
      "expectedEnd",
      "meetingUrl",
      "name",
    ]);
    expect(errors.meetingUrl?.key).toBe("m02ClassroomsErrHttps");
    // Số buổi dự kiến được lưu riêng, không bắt buộc kèm thứ học/ngày bắt đầu.
    expect(validateClassDraft(draft({ sessions: "12" }))).toEqual({});
    expect(validateClassDraft(draft({ sessions: "501" })).sessions?.key).toBe(
      "m02ClassroomsErrSessions",
    );
    expect(
      validateClassDraft(draft({ mode: "IN_PERSON", meetingUrl: "x" })),
    ).toEqual({});
  });

  it("checks session times and their length", () => {
    expect(validateClassDraft(draft({ startTime: "18:30" })).endTime?.key).toBe(
      "m02ClassroomsErrTimePair",
    );
    expect(
      validateClassDraft(draft({ startTime: "20:00", endTime: "18:30" }))
        .endTime?.key,
    ).toBe("m02ClassroomsErrTimeOrder");
    expect(
      validateClassDraft(draft({ startTime: "18:30", endTime: "20:00" })),
    ).toEqual({});
    expect(sessionMinutes("18:30", "20:00")).toBe(90);
    expect(sessionMinutes("20:00", "18:30")).toBeNull();
    expect(sessionMinutes("", "18:30")).toBeNull();
  });
});
