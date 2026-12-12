"use client";

import { useSyncExternalStore } from "react";

/** Nhịp hỏi lại máy chủ trong lúc mất kết nối; giãn dần tới tối đa 1 phút. */
const PROBE_INTERVAL = 10_000;
const PROBE_INTERVAL_MAX = 60_000;
const PROBE_TIMEOUT = 5_000;

let online = true;
/** Một yêu cầu thật vừa không tới được máy chủ: `navigator.onLine` không đáng tin. */
let suspect = false;
let failures = 0;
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
 * để hỏi thử; có phản hồi từ máy chủ, dù mã nào (kể cả 401 hết phiên), là còn
 * kết nối. Ngược lại, có Wi-Fi nhưng không tới được máy chủ thì vẫn là mất kết
 * nối: `apiRequest` báo qua `reportReachability`.
 */
async function check() {
  window.clearTimeout(timer);
  const current = ++round;
  if (navigator.onLine && !suspect) {
    failures = 0;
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
  failures = reachable ? 0 : failures + 1;
  if (reachable) suspect = false;
  set(reachable);
  if (reachable && navigator.onLine) return;
  timer = window.setTimeout(
    () => void check(),
    Math.min(
      PROBE_INTERVAL * 2 ** Math.max(failures - 1, 0),
      PROBE_INTERVAL_MAX,
    ),
  );
}

/** Kết quả của một yêu cầu thật: máy chủ có trả lời (mã nào cũng được) không. */
export function reportReachability(reachable: boolean) {
  if (!listeners.size) return;
  if (!reachable) {
    if (suspect) return;
    suspect = true;
    void check();
  } else if (suspect || !online) {
    suspect = false;
    void check();
  }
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
    suspect = false;
    failures = 0;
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
