import { describe, expect, it } from "vitest";
import { parseEmailCsv } from "../../frontend/src/features/m03/students/csv-email";

describe("STUDENT-039 CSV email preview", () => {
  it("handles BOM, quoted names, duplicate addresses and newlines", () => {
    expect(
      parseEmailCsv(
        '\uFEFFemail,name\r\na@example.com,"An, Bình"\r\nA@example.com,Duplicate\r\nb@example.com,"Bình\nMinh"',
      ),
    ).toEqual([
      { email: "a@example.com", name: "An, Bình" },
      { email: "b@example.com", name: "Bình\nMinh" },
    ]);
  });
  it("rejects an unclosed quote", () => {
    expect(() => parseEmailCsv('email,name\na@example.com,"An')).toThrow(
      "CSV_UNCLOSED_QUOTE",
    );
  });
});
