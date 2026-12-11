"use client";
import { useSyncExternalStore } from "react";
import {
  isSyncSignal,
  REALTIME_TOPICS,
  topicsForKind,
  topicsForSync,
  type RealtimeTopic,
} from "./catalog";

/**
 * Bus tín hiệu realtime trong một tab (ADR 0012). Kết nối SSE (connection.ts)
 * đẩy tín hiệu vào đây; chuông và các màn hình đăng ký theo chủ đề.
 */

export type RealtimeSignal =
  | { type: "notification"; id: string; kind: string; category: string }
  /** Có thể đã lỡ tín hiệu (vừa nối lại): mọi chủ đề tải lại. */
  | { type: "resync" };

export type RealtimeStatus = "idle" | "connecting" | "open" | "closed";

type Handler = (signal: RealtimeSignal) => void;

const handlers = new Map<RealtimeTopic, Set<Handler>>();
const signalHandlers = new Set<Handler>();

/** Nhận mọi tín hiệu (trung tâm thông báo dùng để hiện toast/âm báo). */
export function onSignal(handler: Handler) {
  signalHandlers.add(handler);
  return () => {
    signalHandlers.delete(handler);
  };
}

/** Nhận tín hiệu của một chủ đề (danh sách báo vắng, lịch học…). */
export function onTopic(topic: RealtimeTopic, handler: Handler) {
  const set = handlers.get(topic) ?? new Set<Handler>();
  set.add(handler);
  handlers.set(topic, set);
  return () => {
    set.delete(handler);
    if (!set.size) handlers.delete(topic);
  };
}

export function publishSignal(signal: RealtimeSignal) {
  const sync = signal.type === "notification" && isSyncSignal(signal);
  const topics =
    signal.type !== "notification"
      ? REALTIME_TOPICS
      : sync
        ? topicsForSync(signal.kind)
        : topicsForKind(signal.kind);
  // Tín hiệu đồng bộ không phải thông báo: chuông/toast/âm báo không nhận.
  if (!sync) for (const handler of [...signalHandlers]) safe(handler, signal);
  const called = new Set<Handler>();
  for (const topic of topics)
    for (const handler of [...(handlers.get(topic) ?? [])]) {
      // Một màn hình nghe nhiều chủ đề chỉ được gọi một lần cho mỗi tín hiệu.
      if (called.has(handler)) continue;
      called.add(handler);
      safe(handler, signal);
    }
}

function safe(handler: Handler, signal: RealtimeSignal) {
  try {
    handler(signal);
  } catch {
    // Lỗi của một màn hình không chặn các màn hình khác.
  }
}

// ---- Trạng thái kết nối ----

let status: RealtimeStatus = "idle";
const statusListeners = new Set<() => void>();

export function getRealtimeStatus() {
  return status;
}

export function setRealtimeStatus(next: RealtimeStatus) {
  if (next === status) return;
  status = next;
  statusListeners.forEach((listener) => listener());
}

function subscribeStatus(listener: () => void) {
  statusListeners.add(listener);
  return () => {
    statusListeners.delete(listener);
  };
}

export function useRealtimeStatus() {
  return useSyncExternalStore(
    subscribeStatus,
    getRealtimeStatus,
    () => "idle" as const,
  );
}
