import { describe, it, expect } from "vitest";
import { formatGrade, validateGrade } from "@qllh/domain/client";
import { gradingCsv } from "../../backend/domain/src/m05-grading";
describe("M05-04 và M05-07", () => {
  it("giữ đúng thang và chế độ trên từng ô", () => {
    for (const maxScore of [10, 100]) {
      const grade = {
        mode: "NUMERIC",
        score: 0,
        maxScore,
        passed: null,
      } as const;
      expect(formatGrade(grade)).toEqual({
        kind: "SCORE",
        text: "0/" + maxScore,
      });
      expect(validateGrade(grade, { score: maxScore + 1 })?.code).toBe(
        "SCORE_OUT_OF_RANGE",
      );
      expect(validateGrade(grade, { score: null })?.code).toBe(
        "GRADE_INCOMPLETE",
      );
    }
    expect(
      formatGrade({
        mode: "PASS_FAIL",
        passed: false,
        score: null,
        maxScore: null,
      }),
    ).toEqual({ kind: "FAILED" });
    expect(
      validateGrade(
        { mode: "FEEDBACK_ONLY", maxScore: null },
        { feedback: " " },
      )?.code,
    ).toBe("GRADE_INCOMPLETE");
    expect(
      validateGrade(
        { mode: "FEEDBACK_ONLY", maxScore: null },
        { feedback: "继续努力" },
      ),
    ).toBeNull();
  });
  it("CSV có BOM, bảo toàn dấu phẩy, xuống dòng và chống công thức", () => {
    expect(
      gradingCsv([
        ["a,b", '"甲"', "a\nb"],
        ["=1", "+1", "-1", "@x", "\tx", "\rx", " =1"],
      ]),
    ).toBe(
      `\uFEFF"a,b","""甲""","a\nb"\r\n"'=1","'+1","'-1","'@x","'\tx","'\rx","' =1"\r\n`,
    );
  });
});
