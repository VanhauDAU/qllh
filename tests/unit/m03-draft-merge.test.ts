import { describe, expect, it } from "vitest";
import {
  mergeMarks,
  parseMarks,
  remoteDraft,
  type Entry,
  type Marks,
} from "../../frontend/src/features/m03/attendance/draft-merge";

const mark = (
  membershipId: string,
  status: Entry["status"],
  extra: Partial<Entry> = {},
): Entry => ({
  membershipId,
  status,
  lateMinutes: null,
  earlyLeaveMinutes: null,
  studentNote: null,
  ...extra,
});
const marks = (...entries: Entry[]): Marks =>
  Object.fromEntries(entries.map((entry) => [entry.membershipId, entry]));

describe("gộp nháp điểm danh hai thiết bị (AUD3-01)", () => {
  it("keeps both sides when they touched different students", () => {
    expect(
      mergeMarks({}, marks(mark("a", "LATE")), marks(mark("b", "LATE"))),
    ).toEqual({
      merged: marks(mark("a", "LATE"), mark("b", "LATE")),
      conflicts: [],
    });
  });

  it("reports only the student both sides set differently", () => {
    const { merged, conflicts } = mergeMarks(
      {},
      marks(mark("a", "LATE"), mark("b", "LATE")),
      marks(mark("a", "EXCUSED_ABSENCE"), mark("b", "LATE")),
    );
    expect(conflicts).toEqual(["a"]);
    expect(merged.a?.status).toBe("LATE");
  });

  it("treats clearing a mark back to default as a change", () => {
    const base = marks(mark("a", "LATE"), mark("b", "LATE"));
    expect(mergeMarks(base, marks(mark("b", "LATE")), base)).toEqual({
      merged: marks(mark("b", "LATE")),
      conflicts: [],
    });
    // Bên kia đổi đúng ô vừa bỏ: phải hỏi.
    expect(
      mergeMarks(
        base,
        marks(mark("b", "LATE")),
        marks(mark("a", "UNEXCUSED_ABSENCE"), mark("b", "LATE")),
      ).conflicts,
    ).toEqual(["a"]);
  });

  it("ignores late minutes left over from another status", () => {
    expect(
      mergeMarks(
        {},
        marks(mark("a", "PRESENT", { lateMinutes: 5 })),
        marks(mark("a", "PRESENT")),
      ).conflicts,
    ).toEqual([]);
  });

  it("reads the server draft and drops malformed or outdated payloads", () => {
    expect(parseMarks({ a: { status: "LATE" }, b: null, c: {} })).toEqual(
      marks(mark("a", "LATE")),
    );
    const details = {
      version: 3,
      basedOnVersion: 1,
      payload: { a: { status: "LATE" } },
    };
    expect(remoteDraft(details, 1).marks.a?.status).toBe("LATE");
    expect(remoteDraft(details, 2)).toEqual({ version: 3, marks: {} });
    expect(remoteDraft(undefined, 0)).toEqual({ version: 0, marks: {} });
  });
});
