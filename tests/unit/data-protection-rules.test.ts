import { describe, expect, it, vi } from "vitest";
import {
  attendanceNeedsReason,
  classAllows,
  lessonOpenForRecords,
  lessonPlanWritable,
} from "@qllh/domain/client";
import {
  onSignal,
  onTopic,
  publishSignal,
} from "../../frontend/src/features/realtime/bus";
import { topicsForSync } from "../../frontend/src/features/realtime/catalog";

describe("quyền theo trạng thái lớp/buổi (một nguồn cho service và giao diện)", () => {
  it("opens program only for draft/active classes and records for active/completed", () => {
    expect(classAllows("program", "DRAFT")).toBe(true);
    expect(classAllows("program", "ACTIVE")).toBe(true);
    expect(classAllows("program", "COMPLETED")).toBe(false);
    for (const feature of ["attendance", "feedback"] as const) {
      expect(classAllows(feature, "ACTIVE")).toBe(true);
      expect(classAllows(feature, "COMPLETED")).toBe(true);
      expect(classAllows(feature, "DRAFT")).toBe(false);
      expect(classAllows(feature, "ARCHIVED")).toBe(false);
    }
    expect(attendanceNeedsReason("COMPLETED")).toBe(true);
    expect(attendanceNeedsReason("ACTIVE")).toBe(false);
  });

  it("opens a lesson for attendance/feedback once it started", () => {
    const now = new Date("2026-12-12T10:00:00Z");
    expect(
      lessonOpenForRecords(
        { status: "SCHEDULED", startsAt: "2026-12-12T09:59:00Z" },
        now,
      ),
    ).toBe(true);
    expect(
      lessonOpenForRecords(
        { status: "SCHEDULED", startsAt: "2026-12-12T10:30:00Z" },
        now,
      ),
    ).toBe(false);
    expect(
      lessonOpenForRecords({ status: "COMPLETED", startsAt: now }, now),
    ).toBe(true);
    expect(
      lessonOpenForRecords({ status: "CANCELLED", startsAt: now }, now),
    ).toBe(false);
    expect(lessonPlanWritable("ACTIVE", "DRAFT")).toBe(true);
    expect(lessonPlanWritable("ACTIVE", "CANCELLED")).toBe(false);
    expect(lessonPlanWritable("COMPLETED", "SCHEDULED")).toBe(false);
  });
});

describe("tín hiệu đồng bộ Chương trình (realtime SYNC)", () => {
  it("refreshes program screens without touching the bell/toasts", () => {
    const bell = vi.fn();
    const program = vi.fn();
    const notifications = vi.fn();
    const offs = [
      onSignal(bell),
      onTopic("program", program),
      onTopic("notifications", notifications),
    ];
    publishSignal({
      type: "notification",
      id: "class-1",
      kind: "program_changed",
      category: "SYNC",
    });
    expect(program).toHaveBeenCalledTimes(1);
    expect(bell).not.toHaveBeenCalled();
    expect(notifications).not.toHaveBeenCalled();
    offs.forEach((off) => off());
  });

  it("ignores unknown sync kinds", () => {
    expect(topicsForSync("program_changed")).toEqual(["program"]);
    expect(topicsForSync("program_draft_changed")).toEqual(["program"]);
    expect(topicsForSync("schedule_changed")).toEqual(["schedule"]);
    expect(topicsForSync("something_new")).toEqual([]);
  });
});
