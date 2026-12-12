import { describe, expect, it } from "vitest";
import {
  draftGradeId,
  NEW_GRADE,
  toVersionedGrade,
  worstSaveStatus,
} from "../../frontend/src/features/m05/grading/grade-draft";
import type { Attempt } from "../../frontend/src/features/m05/grading/resources";

const attempt = (grade?: { id: string; state: string; version: number }) =>
  ({
    grades: grade
      ? [{ ...grade, score: "7", passed: null, feedback: "Tốt" }]
      : [],
  }) as unknown as Attempt;

/* Audit 06, M05R-02: bản nháp, bản đã trả và bản sửa không nhầm lẫn nhau. */
describe("định danh bản chấm", () => {
  it("chưa chấm: tạo bản đầu tiên", () => {
    const { generation, version } = toVersionedGrade(attempt());
    expect([generation, version]).toEqual([NEW_GRADE, 0]);
    expect(draftGradeId(generation)).toBeNull();
  });

  it("bản đã trả khác bản nháp cùng mã và không sửa được", () => {
    const draft = toVersionedGrade(
      attempt({ id: "g1", state: "DRAFT", version: 2 }),
    );
    const returned = toVersionedGrade(
      attempt({ id: "g1", state: "RETURNED", version: 3 }),
    );
    expect(draftGradeId(draft.generation)).toBe("g1");
    expect(returned.generation).not.toBe(draft.generation);
    expect(draftGradeId(returned.generation)).toBeUndefined();
  });

  it("TC-G06: báo trạng thái cần chú ý hơn giữa điểm và ghi chú", () => {
    expect(worstSaveStatus(null, null)).toBeNull();
    expect(worstSaveStatus("saved", "error")).toBe("error");
    expect(worstSaveStatus("conflict", "error")).toBe("conflict");
    expect(worstSaveStatus("saved", "pending")).toBe("pending");
  });
});
