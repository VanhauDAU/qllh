import { describe, expect, it } from "vitest";
import { rebaseClassDraft } from "../../frontend/src/features/m02/classrooms/class-detail/settings-tab";

type Draft = Parameters<typeof rebaseClassDraft>[0];
const draft = (values: Record<string, unknown>) =>
  ({ name: "Lớp A", capacity: "20", note: "", ...values }) as unknown as Draft;

describe("cài đặt lớp — giữ thay đổi và xử lý xung đột", () => {
  it("applies only the fields the teacher changed on top of the latest server data", () => {
    const base = draft({});
    const mine = draft({ capacity: "25" });
    // Người khác vừa đổi tên lớp; giáo viên không đụng tới tên.
    const latest = draft({ name: "Lớp A (sáng)" });
    const result = rebaseClassDraft(base, mine, latest);
    expect(result.draft).toMatchObject({
      name: "Lớp A (sáng)",
      capacity: "25",
    });
    expect(result.conflicts).toBe(0);
  });

  it("keeps the teacher's value and counts a conflict when both sides changed a field", () => {
    const result = rebaseClassDraft(
      draft({}),
      draft({ note: "của tôi" }),
      draft({ note: "của người khác" }),
    );
    expect(result.draft).toMatchObject({ note: "của tôi" });
    expect(result.conflicts).toBe(1);
  });

  it("treats a part that was saved before the failure as no longer changed", () => {
    const base = draft({});
    const mine = draft({ name: "Tên mới", capacity: "30" });
    // Bước đổi tên đã lưu, bước sĩ số lỗi: server có tên mới.
    const latest = draft({ name: "Tên mới" });
    const result = rebaseClassDraft(base, mine, latest);
    expect(result.draft).toMatchObject({ name: "Tên mới", capacity: "30" });
    expect(result.conflicts).toBe(0);
  });
});
