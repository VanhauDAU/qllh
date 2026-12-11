import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  onTopic,
  publishSignal,
} from "../../../frontend/src/features/realtime/bus";
import { useLiveRefresh } from "../../../frontend/src/features/realtime/use-live-refresh";

let visibility: DocumentVisibilityState = "visible";

describe("live refresh", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    visibility = "visible";
    vi.spyOn(document, "visibilityState", "get").mockImplementation(
      () => visibility,
    );
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const absence = {
    type: "notification" as const,
    id: "n1",
    kind: "absence_submitted",
    category: "ATTENDANCE",
  };

  it("debounces a burst of related signals into one refresh", () => {
    const refresh = vi.fn();
    renderHook(() => useLiveRefresh(["absences", "attendance"], refresh));
    publishSignal(absence);
    publishSignal({ ...absence, id: "n2" });
    publishSignal({ ...absence, id: "n3", kind: "dispute_opened" });
    vi.advanceTimersByTime(799);
    expect(refresh).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("ignores unrelated topics but reloads on resync", () => {
    const refresh = vi.fn();
    renderHook(() => useLiveRefresh(["documents"], refresh));
    publishSignal(absence);
    vi.advanceTimersByTime(1000);
    expect(refresh).not.toHaveBeenCalled();
    publishSignal({ type: "resync" });
    vi.advanceTimersByTime(1000);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("waits until the tab is visible again", () => {
    const refresh = vi.fn();
    renderHook(() => useLiveRefresh(["absences"], refresh));
    visibility = "hidden";
    publishSignal(absence);
    vi.advanceTimersByTime(1000);
    expect(refresh).not.toHaveBeenCalled();
    visibility = "visible";
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    vi.advanceTimersByTime(1000);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("does not refresh while disabled, then catches up once when re-enabled", () => {
    const refresh = vi.fn();
    const { rerender } = renderHook(
      ({ enabled }) => useLiveRefresh(["absences"], refresh, { enabled }),
      { initialProps: { enabled: false } },
    );
    publishSignal(absence);
    publishSignal({ ...absence, id: "n2" });
    vi.advanceTimersByTime(5000);
    // Đang có nháp: không tải lại để khỏi ghi đè.
    expect(refresh).not.toHaveBeenCalled();
    rerender({ enabled: true });
    vi.advanceTimersByTime(800);
    expect(refresh).toHaveBeenCalledTimes(1);
    // Không tải thừa khi không có tín hiệu mới.
    rerender({ enabled: false });
    rerender({ enabled: true });
    vi.advanceTimersByTime(5000);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("stops listening after unmount", () => {
    const refresh = vi.fn();
    const { unmount } = renderHook(() => useLiveRefresh(["absences"], refresh));
    unmount();
    publishSignal(absence);
    vi.advanceTimersByTime(1000);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("calls a handler subscribed to several matching topics once", () => {
    const handler = vi.fn();
    const offA = onTopic("absences", handler);
    const offB = onTopic("attendance", handler);
    publishSignal({ ...absence, kind: "dispute_opened" });
    expect(handler).toHaveBeenCalledTimes(1);
    offA();
    offB();
  });
});
