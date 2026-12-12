"use client";

import { useSyncExternalStore } from "react";

/** Nhịp hỏi lại máy chủ trong lúc trình duyệt báo mất mạng. */
const PROBE_INTERVAL = 10_000;
const PROBE_TIMEOUT = 5_000;

let online = true;
let round = 0;
let timer: number | undefined;
const listeners = new Set<() => void>();

function set(next: boolean) {
  if (online === next) return;
  online = next;
  listeners.forEach((listener) => listener());
}

/**
 * `navigator.onLine` có thể báo mất mạng trong khi máy chủ vẫn trả lời (chạy
 * local không có mạng, VPN, trình duyệt nhận sai). Vì vậy cờ đó chỉ là dấu hiệu
 * để hỏi thử; có phản hồi từ máy chủ, dù mã nào, là còn kết nối.
 */
async function check() {
  window.clearTimeout(timer);
  const current = ++round;
  if (navigator.onLine) {
    set(true);
    return;
  }
  const reachable = await fetch("/health/live", {
    cache: "no-store",
    signal: AbortSignal.timeout(PROBE_TIMEOUT),
  }).then(
    () => true,
    () => false,
  );
  // Có lượt kiểm tra mới hơn hoặc không còn ai theo dõi.
  if (current !== round || !listeners.size) return;
  set(reachable);
  timer = window.setTimeout(() => void check(), PROBE_INTERVAL);
}

const recheck = () => void check();

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    window.addEventListener("online", recheck);
    window.addEventListener("offline", recheck);
    recheck();
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size) return;
    window.removeEventListener("online", recheck);
    window.removeEventListener("offline", recheck);
    window.clearTimeout(timer);
    round++;
    online = true;
  };
}

/** Còn tới được máy chủ hay không; dùng để khóa nút lưu và báo mất kết nối. */
export function useOnline() {
  return useSyncExternalStore(
    subscribe,
    () => online,
    () => true,
  );
}
