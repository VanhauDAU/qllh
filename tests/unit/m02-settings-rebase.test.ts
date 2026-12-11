import { describe, expect, it } from "vitest";
import {
  rebaseClassDraft,
  withGroups,
} from "../../frontend/src/features/m02/classrooms/class-detail/settings-draft";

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
    expect(result.conflicts).toEqual([]);
  });

  it("keeps the teacher's value and reports the field when both sides changed a field", () => {
    const result = rebaseClassDraft(
      draft({}),
      draft({ note: "của tôi" }),
      draft({ note: "của người khác" }),
    );
    expect(result.draft).toMatchObject({ note: "của tôi" });
    expect(result.conflicts).toEqual(["note"]);
  });

  it("treats a part that was saved before the failure as no longer changed", () => {
    const base = draft({});
    const mine = draft({ name: "Tên mới", capacity: "30" });
    // Bước đổi tên đã lưu, bước sĩ số lỗi: server có tên mới.
    const latest = draft({ name: "Tên mới" });
    const result = rebaseClassDraft(base, mine, latest);
    expect(result.draft).toMatchObject({ name: "Tên mới", capacity: "30" });
    expect(result.conflicts).toEqual([]);
  });

  it("reports related schedule fields as one choice and applies the chosen side", () => {
    const base = draft({ weekdays: [1], startTime: "18:00" });
    const mine = draft({ weekdays: [1, 3], startTime: "18:00", name: "Mới" });
    const latest = draft({ weekdays: [2], startTime: "19:00" });
    const result = rebaseClassDraft(base, mine, latest);
    expect(result.conflicts).toEqual(["schedule"]);
    expect(withGroups(result.draft, latest, ["schedule"])).toMatchObject({
      weekdays: [2],
      startTime: "19:00",
      name: "Mới",
    });
  });

  it("asks again after a page reload while a conflict is still undecided", () => {
    const base = draft({});
    const latest = draft({ note: "của người khác" });
    const first = rebaseClassDraft(base, draft({ note: "của tôi" }), latest);
    // Gốc ghi lại vào bản sao trên máy khi chưa chọn: mục xung đột giữ gốc cũ.
    const kept = withGroups(latest, base, first.conflicts);
    expect(rebaseClassDraft(kept, first.draft, latest).conflicts).toEqual([
      "note",
    ]);
  });
});
