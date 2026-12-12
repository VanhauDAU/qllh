import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  reportReachability,
  useOnline,
} from "../../frontend/src/lib/use-online";
import { apiRequest } from "../../frontend/src/lib/api-client";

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

  it("TC-A15: Wi-Fi is on but the server is unreachable, then recovers with a backoff", async () => {
    flag.mockReturnValue(true);
    request.mockRejectedValue(new TypeError("Failed to fetch"));
    const { result } = renderHook(() => useOnline());
    await act(async () => void (await apiRequest("/api/x")));
    await settle();
    expect(result.current).toBe(false);
    const probes = () =>
      request.mock.calls.filter(([url]) => url === "/health/live").length;
    expect(probes()).toBe(1);
    await settle(10_000);
    expect(probes()).toBe(2);
    await settle(10_000);
    expect(probes()).toBe(2);
    await settle(10_000);
    expect(probes()).toBe(3);
    request.mockResolvedValue(new Response("{}"));
    await settle(40_000);
    expect(result.current).toBe(true);
    const done = request.mock.calls.length;
    await settle(120_000);
    expect(request.mock.calls.length).toBe(done);
  });

  it("TC-A15: an expired session is an answer, not a lost connection", async () => {
    flag.mockReturnValue(true);
    request.mockResolvedValue(
      new Response(JSON.stringify({ error: { code: "UNAUTHENTICATED" } }), {
        status: 401,
      }),
    );
    const { result } = renderHook(() => useOnline());
    await act(async () => void (await apiRequest("/api/x")));
    await settle();
    expect(result.current).toBe(true);
    expect(request).toHaveBeenCalledOnce();
  });

  it("a successful request ends the offline state at once", async () => {
    flag.mockReturnValue(true);
    request.mockRejectedValue(new TypeError("Failed to fetch"));
    const { result } = renderHook(() => useOnline());
    act(() => reportReachability(false));
    await settle();
    expect(result.current).toBe(false);
    act(() => reportReachability(true));
    await settle();
    expect(result.current).toBe(true);
  });
});
