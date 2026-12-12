import { describe, expect, it, vi } from "vitest";
import type { GridReportMatrix } from "../../frontend/src/features/m03/attendance/grid/grid-logic";
import type { FeedbackBoard } from "../../frontend/src/features/m04/feedback/types";
import {
  feedbackForFinish,
  finishBlock,
  finishSteps,
  needsFinishReason,
  runFinishLesson,
  type FinishLessonDetail,
  type FinishStep,
} from "../../frontend/src/features/teaching/finish-lesson-logic";

const now = Date.parse("2026-12-12T12:30:00Z");
const classroom = { id: "class", name: "Lớp", code: "L1", status: "ACTIVE" };
const time = {
  startsAt: "2026-12-12T11:00:00Z",
  endsAt: "2026-12-12T12:00:00Z",
  timezone: "Asia/Ho_Chi_Minh",
};

function setup() {
  const detail: FinishLessonDetail = {
    classroom,
    lesson: {
      id: "lesson",
      classId: "class",
      code: "B001",
      title: null,
      status: "SCHEDULED",
      kind: "REGULAR",
      mode: "IN_PERSON",
      location: null,
      meetingUrl: null,
      version: 1,
      localOrigin: {
        localDate: "2026-12-12",
        startLocal: "18:00",
        endLocal: "19:00",
      },
      recurrenceId: null,
      isSeriesException: false,
      makeupForId: null,
      cancelReason: null,
      completedAt: null,
      ...time,
    },
  };
  const matrix: GridReportMatrix = {
    classroom,
    now: new Date(now).toISOString(),
    rate: null,
    counts: {
      present: 0,
      late: 0,
      excused: 0,
      unexcused: 0,
      pending: 1,
      paused: 0,
      cancelled: 0,
    },
    lessons: [
      {
        id: "lesson",
        code: "B001",
        title: null,
        state: "open",
        status: "SCHEDULED",
        attendanceVersion: 0,
        pendingAbsences: 0,
        draft: null,
        startsAt: time.startsAt,
        endsAt: time.endsAt,
      },
    ],
    rows: [
      {
        studentId: "student",
        membershipId: "member",
        studentName: "An",
        studentCode: "HV1",
        rate: null,
        streak: 0,
        warning: false,
        recorded: 0,
        pending: 1,
        cells: [
          {
            lessonId: "lesson",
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
          },
        ],
      },
    ],
  };
  const board: FeedbackBoard = {
    lesson: {
      id: "lesson",
      code: "B001",
      title: null,
      plan: null,
      classId: "class",
      className: "Lớp",
      ...time,
      status: "SCHEDULED",
      attendanceVersion: 0,
      open: true,
    },
    students: [
      {
        membershipId: "member",
        studentId: "student",
        studentCode: "HV1",
        studentName: "An",
        eligible: true,
        reachable: true,
        recent: [],
        feedback: {
          id: "one",
          rating: "OK",
          tags: [],
          customTags: [],
          message: "",
          version: 1,
          state: "READY",
          sent: null,
        },
      },
    ],
    stats: {
      eligible: 1,
      rated: 1,
      sent: 0,
      sendable: 1,
      distribution: { NEEDS_EFFORT: 0, OK: 1, GREAT: 0, EXCELLENT: 0 },
    },
    emailEnabled: false,
  };
  let unsynced = true;
  const ops = {
    readLesson: vi.fn(async () => structuredClone(detail)),
    readRecords: vi.fn(async () => structuredClone({ matrix, board })),
    flush: vi.fn(async () => {
      unsynced = false;
      return true;
    }),
    save: vi.fn(async () => {
      matrix.rows[0]!.cells[0]!.status = "PRESENT";
      matrix.lessons[0]!.attendanceVersion++;
      return true;
    }),
    send: vi.fn<Parameters<typeof runFinishLesson>[0]["send"]>(async () => {
      const fb = board.students[0]!.feedback;
      fb.sent = {
        rating: fb.rating,
        message: fb.message,
        tags: fb.tags,
        customTags: fb.customTags,
        sentAt: new Date(now).toISOString(),
        sendCount: 1,
      };
      fb.state = "SENT";
      return { ok: true, data: {} };
    }),
    complete: vi.fn<Parameters<typeof runFinishLesson>[0]["complete"]>(
      async () => {
        detail.lesson.status = "COMPLETED";
        return { ok: true, data: {} };
      },
    ),
    failureCode: () => "NETWORK_ERROR",
  };
  const update = vi.fn<Parameters<typeof runFinishLesson>[2]>();
  const run = (
    patch: Partial<Parameters<typeof runFinishLesson>[1]> = {},
    report = update,
  ) =>
    runFinishLesson(
      ops,
      {
        requestedIds: ["member"],
        reason: "",
        attendanceConflict: () => false,
        feedbackConflict: false,
        unsynced,
        now: () => now,
        ...patch,
      },
      report,
    );
  return { matrix, board, detail, ops, update, run };
}

describe("kết thúc buổi", () => {
  it.each(["flush", "attendance", "feedback", "complete"] as const)(
    "dừng tại %s và chỉ chạy phần còn thiếu khi mở lại",
    async (step) => {
      const { ops, update, run } = setup();
      if (step === "flush") ops.flush.mockResolvedValueOnce(false);
      if (step === "attendance") ops.save.mockResolvedValueOnce(false);
      if (step === "feedback")
        ops.send.mockResolvedValueOnce({ ok: false, code: "NETWORK_ERROR" });
      if (step === "complete")
        ops.complete.mockResolvedValueOnce({
          ok: false,
          code: "NETWORK_ERROR",
        });
      expect(await run()).toBe(false);
      expect(update.mock.lastCall).toEqual([
        step,
        expect.objectContaining({ status: "error" }),
      ]);
      const afterReopen = vi.fn<Parameters<typeof runFinishLesson>[2]>();
      expect(await run({}, afterReopen)).toBe(true);
      expect(ops.flush).toHaveBeenCalledTimes(step === "flush" ? 2 : 1);
      expect(ops.save).toHaveBeenCalledTimes(step === "attendance" ? 2 : 1);
      expect(ops.send).toHaveBeenCalledTimes(step === "feedback" ? 2 : 1);
      expect(ops.complete).toHaveBeenCalledTimes(step === "complete" ? 2 : 1);
    },
  );

  it("dùng bản server sau khi phản hồi gửi nhận xét bị mất", async () => {
    const { board, ops, run } = setup();
    ops.send.mockImplementationOnce(async () => {
      const feedback = board.students[0]!.feedback;
      feedback.sent = {
        rating: feedback.rating,
        message: "",
        tags: [],
        customTags: [],
        sentAt: new Date(now).toISOString(),
        sendCount: 1,
      };
      return { ok: false, code: "NETWORK_ERROR" };
    });
    expect(await run()).toBe(false);
    expect(await run()).toBe(true);
    expect(ops.send).toHaveBeenCalledTimes(1);
  });

  it("lấy đúng phiên bản mới trước khi đánh dấu đã dạy và tải lại nếu bị đổi lần nữa", async () => {
    const { detail, ops, run, update } = setup();
    ops.send.mockImplementationOnce(async () => {
      detail.lesson.version = 3;
      return { ok: true, data: {} };
    });
    ops.complete.mockImplementationOnce(async () => {
      detail.lesson.version = 4;
      return {
        ok: false,
        code: "LESSON_STATE_INVALID",
        details: { reason: "STALE_VERSION" },
      };
    });
    expect(await run()).toBe(false);
    expect(ops.complete.mock.calls[0]?.[0].version).toBe(3);
    expect(update).toHaveBeenLastCalledWith("complete", {
      status: "error",
      code: "FINISH_LESSON_CHANGED",
    });
    expect(await run({ requestedIds: [] })).toBe(true);
    expect(ops.complete.mock.calls[1]?.[0].version).toBe(4);
    expect(ops.send).toHaveBeenCalledTimes(1);
  });

  it("coi là xong nếu máy khác đã đánh dấu đã dạy", async () => {
    const { detail, ops, run } = setup();
    ops.complete.mockImplementationOnce(async () => {
      detail.lesson.status = "COMPLETED";
      return {
        ok: false,
        code: "LESSON_STATE_INVALID",
        details: { reason: "STALE_VERSION" },
      };
    });
    expect(await run()).toBe(true);
    expect(await run()).toBe(true);
    expect(ops.complete).toHaveBeenCalledTimes(1);
  });

  it.each(["attendance", "feedback"] as const)(
    "khóa xác nhận khi xung đột %s",
    async (source) => {
      const { ops, run, update } = setup();
      const attendanceConflict = source === "attendance";
      const feedbackConflict = !attendanceConflict;
      const code = finishBlock({
        attendanceConflict,
        feedbackConflict,
        early: false,
        reason: "",
      });
      expect(code).toBe(
        source === "attendance"
          ? "FINISH_ATTENDANCE_CONFLICT"
          : "FINISH_FEEDBACK_CONFLICT",
      );
      expect(
        await run({
          attendanceConflict: () => attendanceConflict,
          feedbackConflict,
        }),
      ).toBe(false);
      expect(update).toHaveBeenLastCalledWith("flush", {
        status: "error",
        code,
      });
      expect(ops.flush).not.toHaveBeenCalled();
      expect(ops.complete).not.toHaveBeenCalled();
    },
  );

  it("yêu cầu lý do kết thúc sớm và gửi lý do đã cắt khoảng trắng", async () => {
    const { ops, run } = setup();
    const earlyNow = () => now - 60 * 60_000;
    expect(needsFinishReason(time.endsAt, earlyNow())).toBe(true);
    expect(needsFinishReason(time.endsAt, Date.parse(time.endsAt))).toBe(false);
    expect(await run({ reason: "  ", now: earlyNow })).toBe(false);
    expect(ops.save).not.toHaveBeenCalled();
    expect(await run({ reason: " Đã dạy hết nội dung ", now: earlyNow })).toBe(
      true,
    );
    expect(ops.complete).toHaveBeenCalledWith(
      expect.anything(),
      "Đã dạy hết nội dung",
    );
  });

  it("lớp không có học viên chỉ đánh dấu đã dạy", async () => {
    const { matrix, ops, run, update } = setup();
    matrix.rows = [];
    expect(await run()).toBe(true);
    expect(ops.flush).not.toHaveBeenCalled();
    expect(ops.save).not.toHaveBeenCalled();
    expect(ops.send).not.toHaveBeenCalled();
    const ran = update.mock.calls
      .filter(([, state]) => state.status === "running")
      .map(([step]) => step);
    expect(ran).toEqual<FinishStep[]>(["complete"]);
  });

  it("tính các bước còn thiếu từ tình trạng hiện tại", () => {
    expect(
      finishSteps({
        eligible: 1,
        unsynced: false,
        needsAttendance: false,
        feedbackIds: ["a"],
      }),
    ).toEqual(["feedback", "complete"]);
  });

  it("giữ nhận xét ở trạng thái sẵn sàng khi bỏ chọn gửi", async () => {
    const { board, ops, run } = setup();
    expect(await run({ requestedIds: [] })).toBe(true);
    expect(ops.save).toHaveBeenCalledOnce();
    expect(ops.send).not.toHaveBeenCalled();
    expect(board.students[0]?.feedback.state).toBe("READY");
  });

  it("tính nhận xét theo nội dung đang soạn, phân biệt bản trùng và bản vừa thay đổi", () => {
    const { board } = setup();
    const student = board.students[0]!;
    expect(
      feedbackForFinish([student], (s) => ({ ...s.feedback, rating: null })),
    ).toEqual({ ids: [], missing: 1 });
    student.feedback.sent = {
      ...student.feedback,
      sentAt: time.endsAt,
      sendCount: 1,
    };
    expect(feedbackForFinish([student], (s) => s.feedback).ids).toEqual([]);
    expect(
      feedbackForFinish([student], (s) => ({
        ...s.feedback,
        message: "Có thêm nhận xét",
      })).ids,
    ).toEqual(["member"]);
  });
});
