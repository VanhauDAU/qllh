"use client";
import {
  publishSignal,
  setRealtimeStatus,
  type RealtimeSignal,
  type RealtimeStatus,
} from "./bus";

/**
 * Kết nối realtime của trình duyệt (ADR 0012).
 * - Một tab "leader" (bầu bằng Web Locks) giữ `EventSource` tới /api/realtime
 *   và phát lại tín hiệu cho các tab khác qua `BroadcastChannel` → mỗi trình
 *   duyệt chỉ một kết nối dù mở nhiều tab. Leader đóng → tab kế tiếp nhận khóa.
 * - Trình duyệt thiếu Web Locks/BroadcastChannel: mỗi tab tự kết nối.
 * - Nối lại sau khi rớt → phát `resync` để chuông và màn hình tải lại.
 */

export const REALTIME_URL = "/api/realtime";
const LOCK_NAME = "qllh-realtime-leader";
const CHANNEL_NAME = "qllh-realtime";
const ACTIVE_KEY = "qllh.realtime.activeTab";
const MIN_RETRY_MS = 5_000;
const MAX_RETRY_MS = 5 * 60_000;

type Message =
  | { type: "signal"; signal: RealtimeSignal }
  | { type: "status"; status: RealtimeStatus }
  | { type: "status?" }
  | { type: "reauth" };

let tabId = "";
let leader = false;

export function realtimeTabId() {
  if (!tabId)
    tabId =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random()}`;
  return tabId;
}

export function isRealtimeLeader() {
  return leader;
}

// ---- Tab đang dùng: chỉ tab này hiện toast/phát âm/thông báo màn hình máy ----

function readActiveTab() {
  try {
    return localStorage.getItem(ACTIVE_KEY);
  } catch {
    return null;
  }
}

function markActiveTab() {
  try {
    localStorage.setItem(ACTIVE_KEY, realtimeTabId());
  } catch {
    // storage bị chặn: leader sẽ đảm nhận
  }
}

/**
 * Tab này có nên trình bày thông báo không: tab hiện/được focus gần nhất; nếu
 * chưa có tab nào được ghi nhận (hoặc storage bị chặn) thì leader đảm nhận.
 */
export function isPresentingTab() {
  const active = readActiveTab();
  return active ? active === realtimeTabId() : leader || !hasCoordination();
}

function hasCoordination() {
  return (
    typeof navigator !== "undefined" &&
    "locks" in navigator &&
    typeof BroadcastChannel !== "undefined"
  );
}

// ---- Kết nối ----

export function startRealtime({
  onReauth,
  url = REALTIME_URL,
}: {
  onReauth: () => void;
  url?: string;
}): () => void {
  if (typeof window === "undefined" || typeof EventSource === "undefined")
    return () => {};
  realtimeTabId();
  const stop = new AbortController();
  const channel =
    typeof BroadcastChannel !== "undefined"
      ? new BroadcastChannel(CHANNEL_NAME)
      : null;
  const post = (message: Message) => {
    try {
      channel?.postMessage(message);
    } catch {
      // kênh đã đóng
    }
  };

  // Tab đang dùng.
  const onVisible = () => {
    if (document.visibilityState === "visible") markActiveTab();
  };
  const onPageHide = () => {
    if (readActiveTab() === realtimeTabId())
      try {
        localStorage.removeItem(ACTIVE_KEY);
      } catch {
        // bỏ qua
      }
  };
  onVisible();
  document.addEventListener("visibilitychange", onVisible);
  window.addEventListener("focus", markActiveTab);
  window.addEventListener("pagehide", onPageHide);

  const deliver = (signal: RealtimeSignal) => {
    publishSignal(signal);
    post({ type: "signal", signal });
  };
  const reportStatus = (status: RealtimeStatus) => {
    setRealtimeStatus(status);
    post({ type: "status", status });
  };
  const reauth = () => {
    post({ type: "reauth" });
    onReauth();
  };

  if (channel)
    channel.onmessage = (event: MessageEvent<Message>) => {
      const message = event.data;
      if (!message || typeof message !== "object") return;
      if (message.type === "signal" && !leader) publishSignal(message.signal);
      else if (message.type === "status" && !leader)
        setRealtimeStatus(message.status);
      else if (message.type === "status?" && leader)
        post({ type: "status", status: currentStatus });
      else if (message.type === "reauth") onReauth();
    };

  let currentStatus: RealtimeStatus = "connecting";
  const runSource = () =>
    new Promise<void>((resolve) => {
      leader = true;
      let source: EventSource | null = null;
      let opened = 0;
      let retryMs = MIN_RETRY_MS;
      let retryTimer: ReturnType<typeof setTimeout> | null = null;
      const setStatus = (status: RealtimeStatus) => {
        currentStatus = status;
        reportStatus(status);
      };
      const close = () => {
        source?.close();
        source = null;
        if (retryTimer) clearTimeout(retryTimer);
        retryTimer = null;
      };
      const open = () => {
        close();
        setStatus("connecting");
        const es = new EventSource(url);
        source = es;
        es.addEventListener("ready", () => {
          retryMs = MIN_RETRY_MS;
          setStatus("open");
          // Lần mở thứ hai trở đi: có thể đã lỡ tín hiệu trong lúc rớt.
          if (opened++ > 0) deliver({ type: "resync" });
        });
        es.addEventListener("notification", (event) => {
          const data = parse((event as MessageEvent<string>).data);
          if (data) deliver({ type: "notification", ...data });
        });
        es.addEventListener("resync", () => deliver({ type: "resync" }));
        es.addEventListener("reauth", () => {
          close();
          setStatus("closed");
          reauth();
        });
        es.onerror = () => {
          if (es.readyState !== EventSource.CLOSED) {
            // Trình duyệt tự nối lại (retry do server đặt).
            setStatus("connecting");
            return;
          }
          // Server trả lỗi (401/503…): EventSource dừng hẳn, tự thử lại có giãn cách.
          close();
          setStatus("closed");
          retryTimer = setTimeout(open, retryMs);
          retryMs = Math.min(retryMs * 2, MAX_RETRY_MS);
        };
      };
      open();
      stop.signal.addEventListener("abort", () => {
        close();
        leader = false;
        resolve();
      });
    });

  if (hasCoordination()) {
    setRealtimeStatus("connecting");
    post({ type: "status?" });
    void navigator.locks
      .request(LOCK_NAME, { signal: stop.signal }, runSource)
      .catch(() => {
        // AbortError khi tab đóng trước khi nhận khóa.
      });
  } else void runSource();

  return () => {
    stop.abort();
    leader = false;
    document.removeEventListener("visibilitychange", onVisible);
    window.removeEventListener("focus", markActiveTab);
    window.removeEventListener("pagehide", onPageHide);
    onPageHide();
    channel?.close();
    setRealtimeStatus("idle");
  };
}

function parse(raw: string) {
  try {
    const data = JSON.parse(raw) as Record<string, unknown>;
    if (
      typeof data.id === "string" &&
      typeof data.kind === "string" &&
      typeof data.category === "string"
    )
      return { id: data.id, kind: data.kind, category: data.category };
  } catch {
    // bỏ qua tín hiệu hỏng
  }
  return null;
}
