import { describe, expect, it } from "vitest";
import { attendanceCsvCell, attendanceRate } from "@qllh/services";

describe("M03 chuyên cần và CSV", () => {
  it("tính 7/9 = 77,78%, vẫn tính vắng có phép trong mẫu số", () => {
    expect(
      attendanceRate([
        ...Array(6).fill("PRESENT"),
        "LATE",
        "EXCUSED_ABSENCE",
        "UNEXCUSED_ABSENCE",
      ]),
    ).toBe(77.78);
    expect(attendanceRate([])).toBeNull();
  });
  it("chặn công thức CSV và thoát dấu nháy", () => {
    expect(attendanceCsvCell("=1+1")).toBe('"\'=1+1"');
    expect(attendanceCsvCell("  @cmd")).toBe('"\'  @cmd"');
    expect(attendanceCsvCell('A"B')).toBe('"A""B"');
  });
});
