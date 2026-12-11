import { act, renderHook } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { messages } from "@qllh/i18n";
import type { BoardStudent } from "../../frontend/src/features/m04/feedback/types";

type Call = { url: string; body: Record<string, unknown> };
const calls: Call[] = [];
let respond: (call: Call) => {
  ok: boolean;
  data?: unknown;
  code?: string;
} = () => ({ ok: true, data: { version: 1 } });

vi.mock("@/lib/api-client", () => ({
  apiRequest: async (url: string, init: { body: Record<string, unknown> }) => {
    const call = { url, body: init.body };
    calls.push(call);
    return respond(call);
  },
  useErrorText: () => (code: string) => code,
}));

const { AUTOSAVE_IDLE_MS } =
  await import("../../frontend/src/lib/autosave/timing");
const { activateDraftScope } =
  await import("../../frontend/src/lib/autosave/draft-backup");
const { useFeedbackDrafts } =
  await import("../../frontend/src/features/m04/feedback/use-feedback-drafts");

const wrapper = ({ children }: { children: ReactNode }) => (
  <NextIntlClientProvider
    locale="vi"
    messages={messages.vi}
    timeZone="Asia/Ho_Chi_Minh"
  >
    {children}
  </NextIntlClientProvider>
);

const student = (version = 0, message = ""): BoardStudent => ({
  membershipId: "m1",
  studentId: "s1",
  studentCode: "HV1",
  studentName: "Học viên",
  reachable: true,
  eligible: true,
  feedback: {
    id: null,
    version,
    state: "EMPTY" as BoardStudent["feedback"]["state"],
    sent: null,
    rating: null,
    tags: [],
    customTags: [],
    message,
  },
  recent: [],
});

describe("useFeedbackDrafts (audit BUG-08/09)", () => {
  beforeEach(() => activateDraftScope({ userId: "u1", workspaceId: "w1" }));
  beforeEach(() => {
    vi.useFakeTimers();
    calls.length = 0;
    respond = () => ({ ok: true, data: { version: 1 } });
    // Bản sao nháp trên máy không được rò sang test sau.
    localStorage.clear();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("sends a pending draft for the same lesson when the component unmounts before the debounce", async () => {
    const { result, unmount } = renderHook(
      () => useFeedbackDrafts("lesson-A", vi.fn()),
      { wrapper },
    );
    act(() => result.current.update(student(), { message: "Chăm chỉ" }));
    // Đổi buổi trước khi tới nhịp tự lưu.
    unmount();
    await act(async () => {
      await vi.runAllTimersAsync();
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toContain("/lessons/lesson-A/feedback/m1");
    expect(calls[0]!.body).toMatchObject({
      message: "Chăm chỉ",
      expectedVersion: 0,
    });
  });

  it("keeps the local draft on FEEDBACK_STALE and only overwrites after the teacher chooses", async () => {
    const refetch = vi.fn();
    respond = () => ({ ok: false, code: "FEEDBACK_STALE" });
    const { result } = renderHook(
      () => useFeedbackDrafts("lesson-A", refetch),
      { wrapper },
    );
    act(() => result.current.update(student(), { message: "Bản của tôi" }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(AUTOSAVE_IDLE_MS);
    });
    expect(refetch).toHaveBeenCalledTimes(1);
    // Server giờ có bản người khác (version 3) nhưng bản đang soạn vẫn giữ.
    const server = student(3, "Bản tab khác");
    expect(result.current.contentFor(server)).toMatchObject({
      message: "Bản của tôi",
      status: "conflict",
    });
    expect(result.current.hasUnsynced).toBe(true);
    // Chưa chọn thì không gửi được nhận xét.
    let flushed = true;
    await act(async () => {
      flushed = await result.current.flush();
    });
    expect(flushed).toBe(false);
    expect(calls).toHaveLength(1);

    // Giữ bản của tôi: ghi lên phiên bản mới nhất của server.
    respond = () => ({ ok: true, data: { version: 4 } });
    await act(async () => {
      result.current.resolve(server, "mine");
      await vi.runAllTimersAsync();
    });
    expect(calls.at(-1)!.body).toMatchObject({
      message: "Bản của tôi",
      expectedVersion: 3,
    });
    expect(result.current.contentFor(student(4))).toMatchObject({
      message: "Bản của tôi",
      status: "saved",
    });
  });

  it("drops the local draft when the teacher picks the saved version", async () => {
    respond = () => ({ ok: false, code: "FEEDBACK_STALE" });
    const { result } = renderHook(
      () => useFeedbackDrafts("lesson-A", vi.fn()),
      { wrapper },
    );
    act(() => result.current.update(student(), { message: "Bản của tôi" }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(AUTOSAVE_IDLE_MS);
    });
    const server = student(3, "Bản tab khác");
    act(() => result.current.resolve(server, "server"));
    expect(result.current.contentFor(server)).toMatchObject({
      message: "Bản tab khác",
      status: null,
    });
    expect(result.current.hasUnsynced).toBe(false);
  });

  it("keeps a failed save as unsynced and retries it", async () => {
    respond = () => ({ ok: false, code: "NETWORK_ERROR" });
    const { result } = renderHook(
      () => useFeedbackDrafts("lesson-A", vi.fn()),
      { wrapper },
    );
    act(() => result.current.update(student(), { message: "Mất mạng" }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(AUTOSAVE_IDLE_MS);
    });
    expect(result.current.contentFor(student())).toMatchObject({
      message: "Mất mạng",
      status: "error",
    });
    expect(result.current.hasUnsynced).toBe(true);
    respond = () => ({ ok: true, data: { version: 1 } });
    await act(async () => {
      result.current.retry(student());
      await vi.runAllTimersAsync();
    });
    expect(calls).toHaveLength(2);
    expect(result.current.contentFor(student(1))).toMatchObject({
      status: "saved",
    });
    expect(result.current.hasUnsynced).toBe(false);
  });

  it("restores an unsent draft from the device after navigating away offline", async () => {
    respond = () => ({ ok: false, code: "NETWORK_ERROR" });
    const first = renderHook(() => useFeedbackDrafts("lesson-A", vi.fn()), {
      wrapper,
    });
    act(() => first.result.current.update(student(), { message: "Mất mạng" }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(AUTOSAVE_IDLE_MS);
    });
    // Chuyển trang trong app (không có beforeunload), lượt gửi cuối cũng lỗi.
    first.unmount();
    await act(async () => {
      await vi.runAllTimersAsync();
    });

    // Có mạng lại, mở lại buổi: bản nháp được khôi phục và gửi lên.
    respond = () => ({ ok: true, data: { version: 1 } });
    calls.length = 0;
    const second = renderHook(() => useFeedbackDrafts("lesson-A", vi.fn()), {
      wrapper,
    });
    expect(second.result.current.contentFor(student())).toMatchObject({
      message: "Mất mạng",
    });
    await act(async () => {
      await vi.runAllTimersAsync();
    });
    expect(calls.at(-1)!.body).toMatchObject({
      message: "Mất mạng",
      expectedVersion: 0,
    });
    expect(second.result.current.hasUnsynced).toBe(false);
    expect(localStorage.length).toBe(0);
  });
});
