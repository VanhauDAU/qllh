import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useOnline } from "../../frontend/src/lib/use-online";

const flag = vi.spyOn(navigator, "onLine", "get");
const request = vi.fn<typeof fetch>();
const settle = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", request);
  request.mockReset();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("useOnline", () => {
  it("does not ask the server while the browser is online", async () => {
    flag.mockReturnValue(true);
    const { result } = renderHook(() => useOnline());
    await settle();
    expect(result.current).toBe(true);
    expect(request).not.toHaveBeenCalled();
  });

  it("stays online when the browser is wrong and the server answers", async () => {
    flag.mockReturnValue(false);
    request.mockResolvedValue(new Response(null, { status: 503 }));
    const { result } = renderHook(() => useOnline());
    await settle();
    expect(request).toHaveBeenCalledOnce();
    expect(result.current).toBe(true);
  });

  it("goes offline when the server is unreachable, then recovers by itself", async () => {
    flag.mockReturnValue(false);
    request.mockRejectedValue(new TypeError("Failed to fetch"));
    const { result } = renderHook(() => useOnline());
    await settle();
    expect(result.current).toBe(false);
    request.mockResolvedValue(new Response("{}"));
    await settle(10_000);
    expect(result.current).toBe(true);
  });

  it("ignores a slow failed check once the browser is back online", async () => {
    flag.mockReturnValue(false);
    let fail: (error: Error) => void = () => undefined;
    request.mockReturnValue(new Promise((_, reject) => (fail = reject)));
    const { result } = renderHook(() => useOnline());
    await settle();
    flag.mockReturnValue(true);
    act(() => void window.dispatchEvent(new Event("online")));
    fail(new Error("timeout"));
    await settle();
    expect(result.current).toBe(true);
  });

  it("stops checking after the last screen closes", async () => {
    flag.mockReturnValue(false);
    request.mockRejectedValue(new TypeError("Failed to fetch"));
    const { unmount } = renderHook(() => useOnline());
    await settle();
    unmount();
    await settle(60_000);
    expect(request).toHaveBeenCalledOnce();
  });
});
