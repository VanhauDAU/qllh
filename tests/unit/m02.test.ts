import { describe, expect, it } from "vitest";
import {
  admissionFormConfigSchema,
  applicationTransitions,
  availableSeats,
  canTransition,
  classInputSchema,
  classTransitions,
  defaultAdmissionFormConfig,
  effectiveAdmission,
  formatCode,
  isInvitationLive,
  normalizeName,
  occupiedSeats,
  toSearchText,
} from "@qllh/domain";

describe("M02 domain", () => {
  it("formats display codes with at least three digits", () => {
    expect(formatCode("KH", 1)).toBe("KH001");
    expect(formatCode("L", 42)).toBe("L042");
    expect(formatCode("HV", 1234)).toBe("HV1234");
    expect(() => formatCode("DK", 0)).toThrow();
  });

  it("normalizes names for duplicate checks but keeps diacritics", () => {
    expect(normalizeName("  Lớp   HSK  1 ")).toBe("lớp hsk 1");
    expect(normalizeName("Lop HSK 1")).not.toBe(normalizeName("Lớp HSK 1"));
  });

  it("builds search text that matches with or without diacritics", () => {
    expect(toSearchText("Đặng Thị Hồng", "汉语")).toBe("dang thi hong 汉语");
    expect(toSearchText(null, "Lớp  Giao tiếp")).toBe("lop giao tiep");
  });

  it("counts paused-with-seat members and live holds as occupied", () => {
    const o = { capacity: 10, active: 6, pausedKeepingSeat: 1, liveHolds: 2 };
    expect(occupiedSeats(o)).toBe(9);
    expect(availableSeats(o)).toBe(1);
    expect(availableSeats({ ...o, liveHolds: 5 })).toBe(0);
  });

  it("derives the effective admission state from class, workspace and window", () => {
    const now = new Date("2026-12-10T00:00:00Z");
    const base = {
      classStatus: "ACTIVE" as const,
      workspaceActive: true,
      admissionStatus: "OPEN" as const,
      opensAt: null,
      closesAt: null,
    };
    expect(effectiveAdmission(base, now)).toBe("OPEN");
    expect(
      effectiveAdmission(
        { ...base, opensAt: new Date("2026-12-11T00:00:00Z") },
        now,
      ),
    ).toBe("SCHEDULED");
    expect(
      effectiveAdmission(
        { ...base, closesAt: new Date("2026-12-10T00:00:00Z") },
        now,
      ),
    ).toBe("CLOSED");
    expect(effectiveAdmission({ ...base, workspaceActive: false }, now)).toBe(
      "CLOSED",
    );
    expect(effectiveAdmission({ ...base, classStatus: "DRAFT" }, now)).toBe(
      "CLOSED",
    );
  });

  it("treats an overdue pending invitation as not live", () => {
    const now = new Date("2026-12-10T00:00:00Z");
    expect(
      isInvitationLive("PENDING", new Date("2026-12-10T00:00:01Z"), now),
    ).toBe(true);
    expect(isInvitationLive("PENDING", now, now)).toBe(false);
    expect(isInvitationLive("ACCEPTED", new Date("2027-01-01"), now)).toBe(
      false,
    );
  });

  it("follows the class and application state machines", () => {
    expect(canTransition(classTransitions, "DRAFT", "ACTIVE")).toBe(true);
    expect(canTransition(classTransitions, "ACTIVE", "ARCHIVED")).toBe(false);
    expect(canTransition(classTransitions, "COMPLETED", "ACTIVE")).toBe(true);
    expect(canTransition(applicationTransitions, "ENROLLED", "PENDING")).toBe(
      false,
    );
    expect(canTransition(applicationTransitions, "REJECTED", "PENDING")).toBe(
      true,
    );
  });

  it("validates class input rules", () => {
    const valid = {
      courseId: "c1",
      name: "Lớp HSK 1",
      capacity: 20,
      mode: "ONLINE",
      meetingUrl: "https://meet.example.com/abc",
      baseFee: "1500000",
      timezone: "Asia/Ho_Chi_Minh",
    };
    expect(classInputSchema.safeParse(valid).success).toBe(true);
    // Hình thức học phí lấy từ chính sách thu (Q15); mặc định trọn khóa.
    expect(classInputSchema.parse(valid).feeUnit).toBe("COURSE");
    expect(
      classInputSchema.parse({
        ...valid,
        feePolicy: { unit: "MONTH", timing: "PREPAID", period: "CALENDAR" },
      }),
    ).toMatchObject({
      feeUnit: "MONTH",
      feePolicy: { unit: "MONTH", timing: "PREPAID", dueDays: null },
    });
    expect(
      classInputSchema.safeParse({
        ...valid,
        feePolicy: { unit: "SESSION", timing: "PREPAID", packages: [] },
      }).success,
    ).toBe(false);
    expect(
      classInputSchema.safeParse({ ...valid, feePolicy: { unit: "YEAR" } })
        .success,
    ).toBe(false);
    // Giờ riêng từng thứ: thứ hợp lệ, giờ HH:MM.
    expect(
      classInputSchema.safeParse({
        ...valid,
        plannedWeekdays: [1, 3],
        plannedStartTime: "18:30",
        plannedEndTime: "20:00",
        plannedDayTimes: { "3": "19:00" },
      }).success,
    ).toBe(true);
    expect(
      classInputSchema.safeParse({ ...valid, mode: "IN_PERSON" }).success,
    ).toBe(false);
    expect(
      classInputSchema.safeParse({ ...valid, meetingUrl: "http://x.example" })
        .success,
    ).toBe(false);
    expect(classInputSchema.safeParse({ ...valid, capacity: 0 }).success).toBe(
      false,
    );
    expect(
      classInputSchema.safeParse({ ...valid, baseFee: "-1" }).success,
    ).toBe(false);
    expect(
      classInputSchema.safeParse({
        ...valid,
        expectedStart: "2027-02-01",
        expectedEnd: "2027-01-01",
      }).success,
    ).toBe(false);
    const planned = classInputSchema.parse({
      ...valid,
      plannedWeekdays: [5, 1, 3, 1],
      plannedStartTime: "18:30",
      plannedEndTime: "20:00",
      plannedSessions: 24,
    });
    expect(planned.plannedWeekdays).toEqual([1, 3, 5]);
    expect(classInputSchema.parse(valid).plannedWeekdays).toEqual([]);
    // Tổng số buổi dự kiến được lưu cả khi chưa chốt thứ học.
    expect(
      classInputSchema.safeParse({ ...valid, plannedSessions: 24 }).success,
    ).toBe(true);
    for (const bad of [
      { plannedStartTime: "18:30" },
      { plannedStartTime: "20:00", plannedEndTime: "18:30" },
      { plannedStartTime: "24:00", plannedEndTime: "24:30" },
      { plannedWeekdays: [7] },
      { plannedWeekdays: [1], plannedSessions: 501 },
    ])
      expect(classInputSchema.safeParse({ ...valid, ...bad }).success).toBe(
        false,
      );
  });

  it("accepts the default admission form and caps custom questions", () => {
    expect(
      admissionFormConfigSchema.safeParse(defaultAdmissionFormConfig).success,
    ).toBe(true);
    const tooMany = {
      ...defaultAdmissionFormConfig,
      customQuestions: Array.from({ length: 6 }, (_, i) => ({
        id: `q${i + 1}`,
        label: "?",
        required: false,
      })),
    };
    expect(admissionFormConfigSchema.safeParse(tooMany).success).toBe(false);
  });

  it("keeps an optional teacher note on the admission form", () => {
    const parse = (teacherNote: unknown) =>
      admissionFormConfigSchema.safeParse({
        ...defaultAdmissionFormConfig,
        teacherNote,
      });
    expect(parse("  Liên hệ Zalo 0900 000 000  ").data?.teacherNote).toBe(
      "Liên hệ Zalo 0900 000 000",
    );
    expect(parse("   ").data?.teacherNote).toBeNull();
    expect(parse("x".repeat(501)).success).toBe(false);
    // Form version cũ không có lời nhắn vẫn hợp lệ.
    expect(
      admissionFormConfigSchema.safeParse(defaultAdmissionFormConfig).data
        ?.teacherNote,
    ).toBeUndefined();
  });
});
