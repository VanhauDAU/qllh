import { act, renderHook } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { messages } from "@qllh/i18n";
import type {
  GridLesson,
  GridRow,
} from "../../frontend/src/features/m03/attendance/grid/grid-logic";

type Call = { url: string; body: Record<string, unknown> };
const calls: Call[] = [];
let respond: (call: Call) => {
  ok: boolean;
  data?: unknown;
  code?: string;
  details?: Record<string, unknown>;
} = () => ({ ok: true, data: { version: 1 } });

vi.mock("@/lib/api-client", () => ({
  apiRequest: async (url: string, init: { body: Record<string, unknown> }) => {
    const call = { url, body: init.body };
    calls.push(call);
    return respond(call);
  },
  useErrorText: () => (code: string) => code,
}));

const { useAttendanceEditing } =
  await import("../../frontend/src/features/m03/attendance/grid/use-attendance-editing");
const { activateDraftScope, readDraftBackup } =
  await import("../../frontend/src/lib/autosave/draft-backup");

const wrapper = ({ children }: { children: ReactNode }) => (
  <NextIntlClientProvider
    locale="vi"
    messages={messages.vi}
    timeZone="Asia/Ho_Chi_Minh"
  >
    {children}
  </NextIntlClientProvider>
);

const lesson = {
  id: "L1",
  code: "B1",
  attendanceVersion: 0,
  state: "open",
  draft: null,
} as unknown as GridLesson;
const lessons = [lesson];
const rows = [
  {
    membershipId: "m1",
    cells: [{ eligible: true, status: null, attendanceId: null }],
  },
] as unknown as GridRow[];
const late = {
  membershipId: "m1",
  status: "LATE" as const,
  lateMinutes: 10,
  earlyLeaveMinutes: null,
  studentNote: null,
};

describe("useAttendanceEditing — cờ dirty và bản nháp (P1)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    calls.length = 0;
    localStorage.clear();
    activateDraftScope({ userId: "u1", workspaceId: "w1" });
    respond = () => ({ ok: true, data: { version: 1 } });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("keeps the unsynced flag and re-sends the draft when saving the lesson fails", async () => {
    const { result } = renderHook(
      () => useAttendanceEditing(vi.fn(), lessons),
      {
        wrapper,
      },
    );
    act(() => result.current.setMark(lesson, "m1", late));
    expect(result.current.hasUnsynced).toBe(true);
    respond = () => ({ ok: false, code: "NETWORK_ERROR" });
    let ok: boolean | undefined;
    await act(async () => {
      ok = await result.current.saveLesson(lesson, rows, 0);
    });
    expect(ok).toBe(false);
    // Trước đây cờ bị bỏ → làm mới realtime ghi đè, nháp không lên server.
    expect(result.current.hasUnsynced).toBe(true);
    expect(result.current.draftFor(lesson).m1).toMatchObject({
      status: "LATE",
    });
    expect(calls.some((call) => call.url.endsWith("/attendance/draft"))).toBe(
      true,
    );
    expect(readDraftBackup("attendance:L1")).not.toBeNull();
  });

  it("clears the flag and the device copy after a successful save", async () => {
    const refetch = vi.fn();
    const { result } = renderHook(
      () => useAttendanceEditing(refetch, lessons),
      {
        wrapper,
      },
    );
    act(() => result.current.setMark(lesson, "m1", late));
    await act(async () => {
      await result.current.saveLesson(lesson, rows, 0, { silent: true });
    });
    expect(result.current.hasUnsynced).toBe(false);
    expect(readDraftBackup("attendance:L1")).toBeNull();
    expect(refetch).toHaveBeenCalled();
  });

  it("sends the standard reason when the class has already ended", async () => {
    const { result } = renderHook(
      () => useAttendanceEditing(vi.fn(), lessons),
      {
        wrapper,
      },
    );
    await act(async () => {
      await result.current.saveLesson(lesson, rows, 0, {
        silent: true,
        classStatus: "COMPLETED",
      });
    });
    expect(calls.at(-1)!.body.reason).toBe(messages.vi.m03GridCompletedReason);
    await act(async () => {
      await result.current.saveLesson(lesson, rows, 0, {
        silent: true,
        classStatus: "ACTIVE",
      });
    });
    expect(calls.at(-1)!.body.reason).toBeUndefined();
  });

  it("restores a draft kept on the device and sends it again", async () => {
    respond = () => ({ ok: false, code: "NETWORK_ERROR" });
    const first = renderHook(() => useAttendanceEditing(vi.fn(), lessons), {
      wrapper,
    });
    act(() => first.result.current.setMark(lesson, "m1", late));
    first.unmount();
    await act(async () => {
      await vi.runAllTimersAsync();
    });
    expect(readDraftBackup("attendance:L1")).not.toBeNull();

    respond = () => ({ ok: true, data: { version: 1 } });
    calls.length = 0;
    const second = renderHook(() => useAttendanceEditing(vi.fn(), lessons), {
      wrapper,
    });
    expect(second.result.current.draftFor(lesson).m1).toMatchObject({
      status: "LATE",
    });
    await act(async () => {
      await vi.runAllTimersAsync();
    });
    expect(calls.at(-1)!.url).toContain("/lessons/L1/attendance/draft");
    expect(second.result.current.hasUnsynced).toBe(false);
    expect(readDraftBackup("attendance:L1")).toBeNull();
  });

  describe("nhiều thiết bị cùng điểm danh (AUD3-01, AUD3-02)", () => {
    const absent = {
      membershipId: "m1",
      status: "UNEXCUSED_ABSENCE" as const,
      lateMinutes: null,
      earlyLeaveMinutes: null,
      studentNote: null,
    };
    const other = { ...absent, membershipId: "m2" };
    const person = (id: string, cell: Record<string, unknown> = {}) => ({
      membershipId: id,
      studentName: id,
      cells: [{ eligible: true, status: null, attendanceId: null, ...cell }],
    });
    const two = [person("m1"), person("m2")] as unknown as GridRow[];
    const flush = () =>
      act(async () => {
        await vi.runAllTimersAsync();
      });
    const drafts = () =>
      calls.filter((call) => call.url.endsWith("/attendance/draft"));
    const marksOf = (call: Call) =>
      Object.fromEntries(
        (call.body.entries as { membershipId: string; status: string }[]).map(
          (e) => [e.membershipId, e.status],
        ),
      );

    it("merges marks made on another device instead of overwriting them", async () => {
      respond = (call) =>
        call.body.expectedDraftVersion === 4
          ? { ok: true, data: { version: 5 } }
          : {
              ok: false,
              code: "ATTENDANCE_DRAFT_STALE",
              details: {
                version: 4,
                basedOnVersion: 0,
                payload: { m2: other },
              },
            };
      const { result } = renderHook(
        () => useAttendanceEditing(vi.fn(), lessons),
        { wrapper },
      );
      act(() => result.current.setMark(lesson, "m1", late));
      await flush();
      expect(drafts().map((call) => call.body.expectedDraftVersion)).toEqual([
        0, 4,
      ]);
      expect(marksOf(drafts()[1]!)).toEqual({
        m1: "LATE",
        m2: "UNEXCUSED_ABSENCE",
      });
      expect(Object.keys(result.current.draftFor(lesson)).sort()).toEqual([
        "m1",
        "m2",
      ]);
      expect(result.current.hasUnsynced).toBe(false);
    });

    it("stops and asks when both devices marked the same student differently", async () => {
      respond = (call) =>
        call.body.expectedDraftVersion === 4
          ? { ok: true, data: { version: 5 } }
          : {
              ok: false,
              code: "ATTENDANCE_DRAFT_STALE",
              details: {
                version: 4,
                basedOnVersion: 0,
                payload: { m1: absent },
              },
            };
      const { result } = renderHook(
        () => useAttendanceEditing(vi.fn(), lessons),
        { wrapper },
      );
      act(() => result.current.setMark(lesson, "m1", late));
      await flush();
      expect(drafts()).toHaveLength(1);
      expect(result.current.hasUnsynced).toBe(true);
      const conflict = result.current.conflictFor(lesson, two, 0)!;
      expect(conflict.kind).toBe("draft");
      expect(conflict.items[0]).toMatchObject({
        mine: { status: "LATE" },
        theirs: { status: "UNEXCUSED_ABSENCE" },
      });
      // Chưa chọn thì không được lưu chính thức.
      let saved: boolean | undefined;
      await act(async () => {
        saved = await result.current.saveLesson(lesson, two, 0);
      });
      expect(saved).toBe(false);
      expect(drafts()).toHaveLength(calls.length);

      await act(async () => {
        await result.current.resolveConflict(lesson, conflict, "mine");
      });
      expect(marksOf(drafts().at(-1)!)).toEqual({ m1: "LATE" });
      expect(result.current.conflictFor(lesson, two, 0)).toBeNull();
      expect(result.current.hasUnsynced).toBe(false);
    });

    it("sends one draft request at a time, in order", async () => {
      let release: (() => void)[] = [];
      let version = 0;
      respond = () =>
        new Promise((resolve) => {
          release.push(() =>
            resolve({ ok: true, data: { version: (version += 1) } }),
          );
        }) as never;
      const { result } = renderHook(
        () => useAttendanceEditing(vi.fn(), lessons),
        { wrapper },
      );
      act(() => result.current.setMark(lesson, "m1", late));
      await act(async () => void (await vi.advanceTimersByTimeAsync(700)));
      act(() => result.current.setMark(lesson, "m2", other));
      await act(async () => void (await vi.advanceTimersByTimeAsync(700)));
      expect(drafts()).toHaveLength(1);
      await act(async () => {
        release.splice(0).forEach((done) => done());
        await vi.advanceTimersByTimeAsync(0);
      });
      expect(drafts()).toHaveLength(2);
      expect(drafts()[1]!.body.expectedDraftVersion).toBe(1);
      expect(Object.keys(marksOf(drafts()[1]!))).toEqual(["m1", "m2"]);
      await act(async () => {
        release.splice(0).forEach((done) => done());
        await vi.advanceTimersByTimeAsync(0);
      });
      release = [];
      expect(result.current.hasUnsynced).toBe(false);
    });

    it("keeps unsaved marks when the lesson was saved elsewhere, then applies them", async () => {
      respond = () => ({ ok: false, code: "ATTENDANCE_STALE" });
      const { result, unmount } = renderHook(
        () => useAttendanceEditing(vi.fn(), lessons),
        { wrapper },
      );
      act(() => result.current.setMark(lesson, "m1", late));
      await act(async () => {
        await result.current.saveLesson(lesson, two, 0);
      });
      const fresh = { ...lesson, attendanceVersion: 1 } as GridLesson;
      const savedRows = [
        person("m1", { status: "PRESENT", attendanceId: "a1" }),
        person("m2", { status: "PRESENT", attendanceId: "a2" }),
      ] as unknown as GridRow[];
      expect(
        result.current.conflictFor(fresh, savedRows, 0)!.items,
      ).toHaveLength(1);

      // Tải lại trang: lựa chọn vẫn còn nhờ bản sao trên máy.
      unmount();
      const again = renderHook(() => useAttendanceEditing(vi.fn(), [fresh]), {
        wrapper,
      });
      const conflict = again.result.current.conflictFor(fresh, savedRows, 0)!;
      expect(conflict).toMatchObject({
        kind: "saved",
        items: [{ membershipId: "m1", mine: { status: "LATE" } }],
      });
      calls.length = 0;
      respond = () => ({ ok: true, data: { attendanceVersion: 2 } });
      await act(async () => {
        await again.result.current.resolveConflict(fresh, conflict, "mine");
      });
      expect(calls).toHaveLength(1);
      expect(calls[0]).toMatchObject({
        url: "/api/m03/attendance/a1/correct",
        body: { status: "LATE", expectedAttendanceVersion: 1 },
      });
      expect(calls[0]!.body.reason).toBeTruthy();
      expect(again.result.current.conflictFor(fresh, savedRows, 0)).toBeNull();
      expect(readDraftBackup("attendance-kept:L1")).toBeNull();
    });

    it("restores device copies only for lessons the server returned", async () => {
      respond = () => ({ ok: false, code: "NETWORK_ERROR" });
      const first = renderHook(() => useAttendanceEditing(vi.fn(), lessons), {
        wrapper,
      });
      act(() => first.result.current.setMark(lesson, "m1", late));
      first.unmount();
      await flush();
      calls.length = 0;
      renderHook(() => useAttendanceEditing(vi.fn(), undefined), { wrapper });
      await flush();
      expect(calls).toHaveLength(0);
    });
  });
});
