import { describe, expect, it } from "vitest";
import {
  calendarDate,
  noScheduleFilters,
  readScheduleUrl,
  validScheduleFilters,
  writeScheduleUrl,
} from "../../frontend/src/features/m03/schedule/calendar-url";

describe("teacher schedule URL", () => {
  it("round-trips both views, a date anchor, a selected day, and the filters", () => {
    for (const view of ["week", "month"] as const) {
      const calendar = { view, anchor: "2026-12-08", selected: "2026-12-11" };
      const filters = {
        classId: "class-1",
        courseId: "course-1",
        status: "SCHEDULED" as const,
      };
      const params = writeScheduleUrl(
        new URLSearchParams("source=home"),
        calendar,
        filters,
      );
      expect(readScheduleUrl(params)).toEqual({ calendar, filters });
      expect(params.get("source")).toBe("home");
    }
  });

  it("ignores unknown views, calendar rollovers, statuses, and malformed IDs", () => {
    expect(
      readScheduleUrl(
        new URLSearchParams(
          "view=year&date=2026-02-29&day=2026-12-41&course=a%2Fb&class=%20&status=PAUSED",
        ),
      ),
    ).toEqual({
      calendar: { view: "week", anchor: null, selected: null },
      filters: noScheduleFilters,
    });
    expect(calendarDate("2028-02-29")?.getDate()).toBe(29);
    expect(calendarDate("2028-2-29")).toBeNull();
  });

  it("ignores unavailable filters and classes belonging to a different course", () => {
    const classes = [
      { id: "first", course: { id: "a" } },
      { id: "second", course: { id: "b" } },
    ];
    expect(
      validScheduleFilters(
        { classId: "first", courseId: "unknown", status: "DRAFT" },
        classes,
      ),
    ).toEqual({ classId: "first", courseId: "", status: "DRAFT" });
    expect(
      validScheduleFilters(
        { classId: "second", courseId: "a", status: "" },
        classes,
      ),
    ).toEqual({ classId: "", courseId: "a", status: "" });
  });

  it("removes cleared options and keeps unrelated parameters", () => {
    const next = writeScheduleUrl(
      new URLSearchParams(
        "source=home&view=month&date=2026-12-09&day=2026-12-08&class=first&course=a&status=DRAFT",
      ),
      { view: "week", anchor: null, selected: null },
      noScheduleFilters,
    );
    expect(next.toString()).toBe("source=home");
  });
});
