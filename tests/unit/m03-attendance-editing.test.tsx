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
} = () => ({ ok: true, data: {} });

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
const { readDraftBackup } =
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
    respond = () => ({ ok: true, data: {} });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("keeps the unsynced flag and re-sends the draft when saving the lesson fails", async () => {
    const { result } = renderHook(() => useAttendanceEditing(vi.fn()), {
      wrapper,
    });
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
    const { result } = renderHook(() => useAttendanceEditing(refetch), {
      wrapper,
    });
    act(() => result.current.setMark(lesson, "m1", late));
    await act(async () => {
      await result.current.saveLesson(lesson, rows, 0, { silent: true });
    });
    expect(result.current.hasUnsynced).toBe(false);
    expect(readDraftBackup("attendance:L1")).toBeNull();
    expect(refetch).toHaveBeenCalled();
  });

  it("sends the standard reason when the class has already ended", async () => {
    const { result } = renderHook(() => useAttendanceEditing(vi.fn()), {
      wrapper,
    });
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
    const first = renderHook(() => useAttendanceEditing(vi.fn()), { wrapper });
    act(() => first.result.current.setMark(lesson, "m1", late));
    first.unmount();
    await act(async () => {
      await vi.runAllTimersAsync();
    });
    expect(readDraftBackup("attendance:L1")).not.toBeNull();

    respond = () => ({ ok: true, data: {} });
    calls.length = 0;
    const second = renderHook(() => useAttendanceEditing(vi.fn()), {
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
});
