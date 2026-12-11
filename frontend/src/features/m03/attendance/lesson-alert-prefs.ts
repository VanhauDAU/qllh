"use client";
import { useCallback, useSyncExternalStore } from "react";

/**
 * Tùy chọn nhắc điểm danh lúc vào học, lưu trên trình duyệt (theo thiết bị):
 * bật/tắt âm báo. Quyền thông báo hệ thống do trình duyệt quản lý
 * (`Notification.permission`), không lưu ở đây.
 */
export type AlertPrefs = { sound: boolean };

const KEY = "qllh:attendance-alert-prefs";
const EVENT = "qllh:attendance-alert-prefs";
const DEFAULT: AlertPrefs = { sound: true };

let cached: { raw: string | null; value: AlertPrefs } | null = null;

function read(): AlertPrefs {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(KEY);
  } catch {
    // Chế độ riêng tư/chặn bộ nhớ: dùng mặc định.
  }
  if (cached && cached.raw === raw) return cached.value;
  let value = DEFAULT;
  try {
    const parsed = raw ? (JSON.parse(raw) as Partial<AlertPrefs>) : {};
    value = { sound: parsed.sound !== false };
  } catch {
    value = DEFAULT;
  }
  cached = { raw, value };
  return value;
}

function subscribe(onChange: () => void) {
  window.addEventListener(EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

export function useAlertPrefs() {
  const prefs = useSyncExternalStore(subscribe, read, () => DEFAULT);
  const update = useCallback((next: Partial<AlertPrefs>) => {
    try {
      window.localStorage.setItem(KEY, JSON.stringify({ ...read(), ...next }));
    } catch {
      // Bỏ qua: không lưu được thì chỉ áp dụng trong phiên.
    }
    window.dispatchEvent(new Event(EVENT));
  }, []);
  return [prefs, update] as const;
}

export function readAlertPrefs() {
  return read();
}

/* ---------- Quyền thông báo hệ thống ---------- */

export type NotifyPermission = NotificationPermission | "unsupported";

const PERMISSION_EVENT = "qllh:notification-permission";

function readPermission(): NotifyPermission {
  return typeof Notification === "undefined"
    ? "unsupported"
    : Notification.permission;
}

function subscribePermission(onChange: () => void) {
  window.addEventListener(PERMISSION_EVENT, onChange);
  // Người dùng có thể đổi quyền trong cài đặt trang rồi quay lại tab.
  window.addEventListener("focus", onChange);
  return () => {
    window.removeEventListener(PERMISSION_EVENT, onChange);
    window.removeEventListener("focus", onChange);
  };
}

export function useNotifyPermission() {
  const permission = useSyncExternalStore(
    subscribePermission,
    readPermission,
    () => "default" as NotifyPermission,
  );
  const request = useCallback(async () => {
    if (typeof Notification === "undefined") return;
    try {
      await Notification.requestPermission();
    } finally {
      window.dispatchEvent(new Event(PERMISSION_EVENT));
    }
  }, []);
  return [permission, request] as const;
}

/* ---------- Âm báo ---------- */

let audio: AudioContext | null = null;

/** Tạo/khôi phục AudioContext; trình duyệt chỉ cho phát sau một thao tác người dùng. */
function context() {
  if (typeof window === "undefined") return null;
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctor) return null;
  audio ??= new Ctor();
  if (audio.state === "suspended") void audio.resume().catch(() => {});
  return audio;
}

/** Gắn một lần: lần chạm/bấm phím đầu tiên mở khóa âm thanh cho cả phiên. */
export function unlockAudioOnGesture() {
  const unlock = () => {
    context();
    window.removeEventListener("pointerdown", unlock);
    window.removeEventListener("keydown", unlock);
  };
  window.addEventListener("pointerdown", unlock, { once: true });
  window.addEventListener("keydown", unlock, { once: true });
  return unlock;
}

/**
 * Chuông hai nốt tổng hợp bằng Web Audio (không cần tệp âm thanh), lặp hai
 * lần. Im lặng nếu trình duyệt chưa cho phát.
 */
export function playChime() {
  const ctx = context();
  if (!ctx) return;
  const start = ctx.currentTime + 0.05;
  const notes = [
    [0, 880],
    [0.18, 1318.5],
    [0.7, 880],
    [0.88, 1318.5],
  ] as const;
  for (const [offset, freq] of notes) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = freq;
    const at = start + offset;
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.35, at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.6);
    osc.connect(gain).connect(ctx.destination);
    osc.start(at);
    osc.stop(at + 0.65);
  }
}
