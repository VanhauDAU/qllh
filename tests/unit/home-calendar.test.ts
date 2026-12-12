// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  homeCalendarWindow,
  isActivityLesson,
  startOfZonedDay,
} from "../../frontend/src/features/portals/shared/home-parts";

describe("mốc lịch trang chủ theo ngày địa phương", () => {
  it.each([
    [
      "Asia/Ho_Chi_Minh",
      "2026-03-08T05:00:00Z",
      "2026-03-07T17:00:00.000Z",
      "2026-03-08T17:00:00.000Z",
      "2026-03-14T17:00:00.000Z",
      "2025-11-15T17:00:00.000Z",
    ],
    [
      "Asia/Shanghai",
      "2026-11-01T05:00:00Z",
      "2026-10-31T16:00:00.000Z",
      "2026-11-01T16:00:00.000Z",
      "2026-11-07T16:00:00.000Z",
      "2026-07-11T16:00:00.000Z",
    ],
    [
      "America/New_York",
      "2026-03-08T15:00:00Z",
      "2026-03-08T05:00:00.000Z",
      "2026-03-09T04:00:00.000Z",
      "2026-03-15T04:00:00.000Z",
      "2025-11-16T05:00:00.000Z",
    ],
    [
      "America/New_York",
      "2026-11-01T16:00:00Z",
      "2026-11-01T04:00:00.000Z",
      "2026-11-02T05:00:00.000Z",
      "2026-11-08T05:00:00.000Z",
      "2026-07-12T04:00:00.000Z",
    ],
  ])(
    "tính đúng nửa đêm và cửa sổ lịch ở %s, tại %s",
    (zone, iso, day, tomorrow, week, activity) => {
      const now = new Date(iso);
      expect(startOfZonedDay(now, zone).toISOString()).toBe(day);
      const window = homeCalendarWindow(now, zone, 16);
      expect(window.tomorrowStart.toISOString()).toBe(tomorrow);
      expect(window.weekEnd.toISOString()).toBe(week);
      expect(window.heatFrom.toISOString()).toBe(activity);
    },
  );

  it("chỉ tính buổi hợp lệ đã hết giờ", () => {
    const now = new Date("2026-12-12T08:00:00Z");
    for (const status of ["SCHEDULED", "COMPLETED"])
      expect(isActivityLesson({ status, endsAt: now }, now)).toBe(true);
    for (const status of ["CANCELLED", "DRAFT"])
      expect(isActivityLesson({ status, endsAt: now }, now)).toBe(false);
    expect(
      isActivityLesson(
        { status: "SCHEDULED", endsAt: new Date(now.getTime() + 1) },
        now,
      ),
    ).toBe(false);
  });
});
