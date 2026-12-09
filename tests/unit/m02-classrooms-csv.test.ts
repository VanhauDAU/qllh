import { describe, expect, it } from "vitest";
import { classStudentsCsv } from "@qllh/services";

describe("M02 classrooms CSV", () => {
  it("writes UTF-8 BOM and escapes spreadsheet formulas and quotes", () => {
    const csv = classStudentsCsv([
      {
        code: "HV001",
        name: '=HYPERLINK("x")',
        status: "ACTIVE",
        joinedAt: new Date("2026-12-09T00:00:00.000Z"),
        endedAt: null,
      },
    ]);
    expect(csv.startsWith("\uFEFFcode,name,status,joinedAt,endedAt\r\n")).toBe(
      true,
    );
    expect(csv).toContain('"\'=HYPERLINK(""x"")"');
    expect(csv.endsWith("\r\n")).toBe(true);
  });
});
