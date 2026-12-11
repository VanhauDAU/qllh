import type { RealtimeEvent, RealtimeHub } from "./hub";

/**
 * Luồng Server-Sent Events cho một người dùng (ADR 0012).
 * - `retry` 5 giây; heartbeat mỗi 25 giây (dưới timeout nhàn rỗi 100 giây của
 *   Cloudflare) để proxy không cắt kết nối.
 * - Kiểm tra lại phiên định kỳ: phiên hết hạn/bị thu hồi → gửi `reauth` rồi đóng.
 * - Chỉ gửi định danh + loại thông báo; không bao giờ gửi nội dung nghiệp vụ.
 */

export const SSE_HEADERS = {
  "content-type": "text/event-stream; charset=utf-8",
  "cache-control": "no-cache, no-store, no-transform",
  connection: "keep-alive",
  // Tắt đệm ở proxy kiểu nginx; Caddy tự flush với text/event-stream.
  "x-accel-buffering": "no",
} as const;

export const SSE_TIMING = {
  retryMs: 5_000,
  heartbeatMs: 25_000,
  recheckMs: 5 * 60_000,
} as const;

export type SessionCheck = () => Promise<"ok" | "expired">;

export function sseMessage(event: string, data: unknown) {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

function frame(event: RealtimeEvent) {
  return event.type === "notification"
    ? sseMessage("notification", {
        id: event.id,
        kind: event.kind,
        category: event.category,
      })
    : sseMessage("resync", {});
}

/**
 * Mở luồng; trả `null` khi hub từ chối vì vượt giới hạn kết nối.
 * `signal` là `request.signal`: trình duyệt đóng tab → dọn sạch.
 */
export function createRealtimeStream({
  hub,
  userId,
  signal,
  checkSession,
  timing = SSE_TIMING,
}: {
  hub: RealtimeHub;
  userId: string;
  signal: AbortSignal;
  checkSession: SessionCheck;
  timing?: { retryMs: number; heartbeatMs: number; recheckMs: number };
}): ReadableStream<Uint8Array> | null {
  const encoder = new TextEncoder();
  let controller: ReadableStreamDefaultController<Uint8Array> | null = null;
  let closed = false;
  const pending: string[] = [];

  const send = (chunk: string) => {
    if (closed) return;
    if (!controller) {
      pending.push(chunk);
      return;
    }
    try {
      controller.enqueue(encoder.encode(chunk));
    } catch {
      cleanup();
    }
  };

  const unsubscribe = hub.subscribe(userId, (event) => send(frame(event)));
  if (!unsubscribe) return null;

  const heartbeat = setInterval(() => send(": ping\n\n"), timing.heartbeatMs);
  const recheck = setInterval(() => {
    void checkSession()
      .then((state) => {
        if (state !== "expired") return;
        send(sseMessage("reauth", {}));
        cleanup(true);
      })
      // Lỗi tạm thời (DB bận): giữ luồng, lần sau kiểm lại.
      .catch(() => {});
  }, timing.recheckMs);

  function cleanup(closeStream = false) {
    if (closed) return;
    closed = true;
    clearInterval(heartbeat);
    clearInterval(recheck);
    unsubscribe?.();
    signal.removeEventListener("abort", onAbort);
    if (closeStream)
      try {
        controller?.close();
      } catch {
        // đã đóng
      }
  }
  function onAbort() {
    cleanup(true);
  }
  signal.addEventListener("abort", onAbort);
  if (signal.aborted) onAbort();

  return new ReadableStream<Uint8Array>({
    start(ctrl) {
      controller = ctrl;
      ctrl.enqueue(encoder.encode(`retry: ${timing.retryMs}\n\n`));
      ctrl.enqueue(encoder.encode(sseMessage("ready", {})));
      for (const chunk of pending.splice(0)) send(chunk);
      if (closed)
        try {
          ctrl.close();
        } catch {
          // đã đóng
        }
    },
    cancel() {
      cleanup();
    },
  });
}
