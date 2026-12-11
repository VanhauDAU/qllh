import { describe, expect, it } from "vitest";
import {
  buildSaveEntries,
  columnSummary,
  defaultWindowStart,
  effectiveMark,
  markForKey,
  moveFocus,
  serverDraft,
  suggestedMark,
  type GridCell,
  type GridLesson,
  type GridRow,
} from "../../frontend/src/features/m03/attendance/grid/grid-logic";
import {
  attendanceHref,
  isAttendanceLessonPage,
} from "../../frontend/src/features/m03/attendance/links";

const lesson = (over: Partial<GridLesson> = {}): GridLesson => ({
  id: "L1",
  code: "B001",
  title: null,
  startsAt: "2026-12-10T10:00:00Z",
  endsAt: "2026-12-10T11:30:00Z",
  status: "SCHEDULED",
  attendanceVersion: 0,
  state: "open",
  pendingAbsences: 0,
  draft: null,
  ...over,
});
const cell = (over: Partial<GridCell> = {}): GridCell => ({
  lessonId: "L1",
  eligible: true,
  status: null,
  ineligibleReason: null,
  attendanceId: null,
  studentNote: null,
  lateMinutes: null,
  earlyLeaveMinutes: null,
  historical: false,
  absence: null,
  pending: true,
  ...over,
});
const row = (id: string, c: GridCell): GridRow => ({
  membershipId: id,
  studentId: `s-${id}`,
  studentName: id,
  studentCode: id,
  cells: [c],
  rate: null,
  streak: 0,
  warning: false,
  pending: 0,
});

describe("Bảng điểm danh — phím tắt và di chuyển (Q11)", () => {
  it("Z/X/V/C ánh xạ đúng trạng thái, không phân biệt hoa thường", () => {
    expect(markForKey("z")).toBe("PRESENT");
    expect(markForKey("X")).toBe("LATE");
    expect(markForKey("v")).toBe("UNEXCUSED_ABSENCE");
    expect(markForKey("C")).toBe("EXCUSED_ABSENCE");
    expect(markForKey("a")).toBeNull();
  });
  it("phím mũi tên không vượt biên", () => {
    expect(moveFocus({ row: 0, col: 0 }, "ArrowUp", 3, 4)).toEqual({
      row: 0,
      col: 0,
    });
    expect(moveFocus({ row: 2, col: 3 }, "ArrowRight", 3, 4)).toEqual({
      row: 2,
      col: 3,
    });
    expect(moveFocus({ row: 1, col: 1 }, "ArrowDown", 3, 4)).toEqual({
      row: 2,
      col: 1,
    });
    expect(moveFocus({ row: 1, col: 1 }, "Tab", 3, 4)).toBeNull();
  });
  it("cửa sổ mặc định chứa buổi gần nhất đã bắt đầu, còn thấy buổi sắp tới", () => {
    const states = [
      ...Array<GridLesson["state"]>(20).fill("open"),
      ...Array<GridLesson["state"]>(5).fill("upcoming"),
    ].map((state) => ({ state }));
    const start = defaultWindowStart(states, 12);
    expect(start).toBe(10); // buổi 20 (index 19) nằm trong 10..21
    expect(defaultWindowStart(states.slice(0, 8), 12)).toBe(0);
  });
});

describe("Bảng điểm danh — nháp và lưu đủ roster (M03)", () => {
  it("nháp của server chỉ dùng khi đúng phiên bản điểm danh", () => {
    const payload = { m1: { membershipId: "m1", status: "LATE" } };
    expect(
      serverDraft(lesson({ draft: { payload, basedOnVersion: 0 } })).m1?.status,
    ).toBe("LATE");
    expect(
      serverDraft(
        lesson({ attendanceVersion: 2, draft: { payload, basedOnVersion: 1 } }),
      ),
    ).toEqual({});
  });
  it("mặc định Có mặt: buổi đã diễn ra luôn lưu được, không có ô “chưa điểm danh”", () => {
    const rows = [
      row("m1", cell()),
      row(
        "m2",
        cell({ absence: { status: "APPROVED", needsReconfirm: false } }),
      ),
      row("m3", cell({ eligible: false })),
    ];
    // Chưa đổi gì: vẫn lưu được, ô lấy mặc định.
    expect(columnSummary(lesson(), rows, 0, {})).toMatchObject({
      eligible: 2,
      saved: 0,
      drafted: 0,
      defaulted: 2,
      ready: true,
    });
    expect(
      buildSaveEntries(rows, 0, {}).map((e) => [e.membershipId, e.status]),
    ).toEqual([
      ["m1", "PRESENT"],
      ["m2", "EXCUSED_ABSENCE"],
    ]);
    // Đổi một ô: ô đó lấy nháp, ô còn lại vẫn mặc định.
    const late = {
      m1: {
        membershipId: "m1",
        status: "LATE" as const,
        lateMinutes: 10,
        earlyLeaveMinutes: null,
        studentNote: null,
      },
    };
    expect(columnSummary(lesson(), rows, 0, late).drafted).toBe(1);
    expect(buildSaveEntries(rows, 0, late)[0]).toMatchObject({
      status: "LATE",
      lateMinutes: 10,
    });
    expect(effectiveMark(rows[0]!.cells[0]!, null)).toEqual({
      mark: "PRESENT",
      source: "default",
    });
    // Buổi sắp tới thì không lưu.
    expect(
      columnSummary(lesson({ state: "upcoming" }), rows, 0, {}).ready,
    ).toBe(false);
  });
  it("ô đã lưu gửi lại đúng giá trị cũ để service bỏ qua (không cần lý do)", () => {
    const rows = [
      row(
        "m1",
        cell({
          status: "LATE",
          attendanceId: "a1",
          lateMinutes: 12,
          studentNote: "Kẹt xe",
        }),
      ),
      row("m2", cell()),
    ];
    const entries = buildSaveEntries(rows, 0, {
      m2: {
        membershipId: "m2",
        status: "PRESENT",
        lateMinutes: 5,
        earlyLeaveMinutes: null,
        studentNote: "  ",
      },
    });
    expect(entries).toEqual([
      {
        membershipId: "m1",
        status: "LATE",
        lateMinutes: 12,
        earlyLeaveMinutes: null,
        studentNote: "Kẹt xe",
      },
      {
        membershipId: "m2",
        status: "PRESENT",
        lateMinutes: null,
        earlyLeaveMinutes: null,
        studentNote: null,
      },
    ]);
  });
  it("mặc định là Vắng có phép khi đơn báo vắng đã duyệt (M03)", () => {
    expect(suggestedMark(cell())).toBe("PRESENT");
    expect(
      suggestedMark(
        cell({ absence: { status: "APPROVED", needsReconfirm: false } }),
      ),
    ).toBe("EXCUSED_ABSENCE");
    expect(
      suggestedMark(
        cell({ absence: { status: "APPROVED", needsReconfirm: true } }),
      ),
    ).toBe("PRESENT");
  });
});

describe("Luồng chuẩn — một đường dẫn điểm danh", () => {
  it("mọi lối vào dẫn về tab Điểm danh của lớp", () => {
    expect(attendanceHref("c1")).toBe("/giaovien/lop-hoc/c1?tab=diem-danh");
    expect(attendanceHref("c1", "l 2")).toBe(
      "/giaovien/lop-hoc/c1?tab=diem-danh&buoi=l%202",
    );
    const search = new URLSearchParams("tab=diem-danh&buoi=l2");
    expect(
      isAttendanceLessonPage("/giaovien/lop-hoc/c1", search, "c1", "l2"),
    ).toBe(true);
    expect(
      isAttendanceLessonPage("/giaovien/lop-hoc/c1", search, "c1", "l3"),
    ).toBe(false);
  });
});
