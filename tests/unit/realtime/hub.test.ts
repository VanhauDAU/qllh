// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  RealtimeHub,
  REALTIME_LIMITS,
  type StartListener,
} from "../../../backend/src/realtime/hub";
import {
  createRealtimeStream,
  sseMessage,
} from "../../../backend/src/realtime/sse";

function fakeHub() {
  let options: Parameters<StartListener>[0] | null = null;
  const start = vi.fn<StartListener>((next) => {
    options = next;
    return { connected: () => true, close: async () => {} };
  });
  const hub = new RealtimeHub(start);
  return {
    hub,
    start,
    notify: (payload: unknown) =>
      options!.onNotify("qllh_realtime", JSON.stringify(payload)),
    connect: (first: boolean) => options!.onConnect?.({ first }),
  };
}

describe("realtime hub", () => {
  it("starts LISTEN lazily and routes a signal only to its owner", () => {
    const { hub, start, notify } = fakeHub();
    expect(start).not.toHaveBeenCalled();
    const alice = vi.fn();
    const bob = vi.fn();
    hub.subscribe("alice", alice);
    hub.subscribe("bob", bob);
    expect(start).toHaveBeenCalledTimes(1);
    expect(start.mock.calls[0]![0].channels).toEqual(["qllh_realtime"]);
    notify({ u: "alice", id: "n1", k: "absence_submitted", c: "ATTENDANCE" });
    expect(alice).toHaveBeenCalledWith({
      type: "notification",
      id: "n1",
      kind: "absence_submitted",
      category: "ATTENDANCE",
    });
    expect(bob).not.toHaveBeenCalled();
  });

  it("ignores malformed payloads", () => {
    const { hub, notify } = fakeHub();
    const alice = vi.fn();
    hub.subscribe("alice", alice);
    notify({ u: "alice" });
    notify("not json at all");
    expect(alice).not.toHaveBeenCalled();
  });

  it("asks every stream to resync after LISTEN reconnects, not on first connect", () => {
    const { hub, connect } = fakeHub();
    const alice = vi.fn();
    hub.subscribe("alice", alice);
    connect(true);
    expect(alice).not.toHaveBeenCalled();
    connect(false);
    expect(alice).toHaveBeenCalledWith({ type: "resync" });
  });

  it("caps connections per user and frees the slot on unsubscribe", () => {
    const { hub } = fakeHub();
    const offs = Array.from({ length: REALTIME_LIMITS.perUser }, () =>
      hub.subscribe("alice", () => {}),
    );
    expect(offs.every(Boolean)).toBe(true);
    expect(hub.subscribe("alice", () => {})).toBeNull();
    offs[0]!();
    offs[0]!(); // gọi hai lần không trừ hai lần
    expect(hub.size()).toBe(REALTIME_LIMITS.perUser - 1);
    expect(hub.subscribe("alice", () => {})).not.toBeNull();
  });
});

async function readAll(stream: ReadableStream<Uint8Array>) {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text;
    text += decoder.decode(value);
  }
}

describe("realtime SSE stream", () => {
  afterEach(() => vi.useRealTimers());

  it("sends retry, ready, ids-only notifications and heartbeats, then cleans up on abort", async () => {
    vi.useFakeTimers();
    const { hub, notify } = fakeHub();
    const abort = new AbortController();
    const stream = createRealtimeStream({
      hub,
      userId: "alice",
      signal: abort.signal,
      checkSession: async () => "ok",
      timing: { retryMs: 5000, heartbeatMs: 1000, recheckMs: 60_000 },
    })!;
    const text = readAll(stream);
    notify({ u: "alice", id: "n1", k: "lesson_cancelled", c: "SCHEDULE" });
    vi.advanceTimersByTime(1000);
    expect(hub.size()).toBe(1);
    abort.abort();
    expect(hub.size()).toBe(0);
    const body = await text;
    expect(body.startsWith("retry: 5000\n\n")).toBe(true);
    expect(body).toContain(sseMessage("ready", {}));
    expect(body).toContain(
      'event: notification\ndata: {"id":"n1","kind":"lesson_cancelled","category":"SCHEDULE"}\n\n',
    );
    expect(body).toContain(": ping\n\n");
  });

  it("sends reauth and closes when the session has ended", async () => {
    vi.useFakeTimers();
    const { hub } = fakeHub();
    const stream = createRealtimeStream({
      hub,
      userId: "alice",
      signal: new AbortController().signal,
      checkSession: async () => "expired",
      timing: { retryMs: 5000, heartbeatMs: 60_000, recheckMs: 1000 },
    })!;
    const text = readAll(stream);
    await vi.advanceTimersByTimeAsync(1000);
    expect(await text).toContain(sseMessage("reauth", {}));
    expect(hub.size()).toBe(0);
  });

  it("refuses to open when the hub is full", () => {
    const { hub } = fakeHub();
    for (let i = 0; i < REALTIME_LIMITS.perUser; i++)
      hub.subscribe("alice", () => {});
    expect(
      createRealtimeStream({
        hub,
        userId: "alice",
        signal: new AbortController().signal,
        checkSession: async () => "ok",
      }),
    ).toBeNull();
  });
});
