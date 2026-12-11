"use client";
import { useSyncExternalStore } from "react";

/**
 * Cài đặt âm thanh và thông báo — lưu trên thiết bị này (localStorage), đồng bộ
 * giữa các tab qua sự kiện `storage` (ADR 0012, chủ dự án chọn 11/12/2026).
 * - mascot: giọng Pinky khi tương tác (khóa cũ `qllh.mascot.sound`, giữ nguyên).
 * - notifications: giọng Pinky báo khi có thông báo mới.
 * - toasts: tiếng "ting" nhỏ khi hiện toast.
 * - desktop: thông báo trên màn hình máy khi tab đang ẩn (mặc định tắt, cần quyền).
 */
export type SoundPref = "mascot" | "notifications" | "toasts" | "desktop";

const KEYS: Record<SoundPref, string> = {
  mascot: "qllh.mascot.sound",
  notifications: "qllh.sound.notifications",
  toasts: "qllh.sound.toasts",
  desktop: "qllh.notify.desktop",
};

const DEFAULTS: Record<SoundPref, boolean> = {
  mascot: true,
  notifications: true,
  toasts: true,
  desktop: false,
};

/** Giá trị khi storage bị chặn (chế độ riêng tư): vẫn áp dụng trong phiên. */
const memory = new Map<SoundPref, boolean>();
const listeners = new Set<() => void>();

export function getSoundPref(pref: SoundPref): boolean {
  if (typeof window === "undefined") return DEFAULTS[pref];
  try {
    const value = localStorage.getItem(KEYS[pref]);
    if (value === "on") return true;
    if (value === "off") return false;
  } catch {
    // storage bị chặn
  }
  return memory.get(pref) ?? DEFAULTS[pref];
}

export function setSoundPref(pref: SoundPref, enabled: boolean) {
  memory.set(pref, enabled);
  try {
    localStorage.setItem(KEYS[pref], enabled ? "on" : "off");
  } catch {
    // Chế độ riêng tư chặn storage: giữ trong bộ nhớ.
  }
  listeners.forEach((listener) => listener());
}

const KEY_SET = new Set(Object.values(KEYS));

export function subscribeSoundPrefs(listener: () => void) {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || KEY_SET.has(event.key)) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** Đọc/ghi một cài đặt trong component (SSR trả giá trị mặc định). */
export function useSoundPref(pref: SoundPref) {
  const value = useSyncExternalStore(
    subscribeSoundPrefs,
    () => getSoundPref(pref),
    () => DEFAULTS[pref],
  );
  return [value, (next: boolean) => setSoundPref(pref, next)] as const;
}
