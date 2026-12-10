"use client";
import { useEffect, useSyncExternalStore } from "react";
import {
  armMascotAudio,
  isMascotSoundEnabled,
  playMascotCue,
  prefetchMascotCue,
  setMascotSoundEnabled,
  subscribeMascotSound,
} from "../sound/player";

/** Bật/tắt âm thanh Pinky (lưu trên thiết bị, mặc định bật). */
export function useMascotSoundEnabled() {
  const enabled = useSyncExternalStore(
    subscribeMascotSound,
    isMascotSoundEnabled,
    () => true,
  );
  return [enabled, setMascotSoundEnabled] as const;
}

const api = {
  /** Phát theo ngữ cảnh; trả về thời lượng (ms) clip được phát, 0 nếu im lặng. */
  play: (cue: Parameters<typeof playMascotCue>[0]) => playMascotCue(cue),
  /** Tải trước tệp của ngữ cảnh (ưu tiên thấp), không phát. */
  prefetch: (cue: Parameters<typeof prefetchMascotCue>[0]) =>
    prefetchMascotCue(cue),
};

/**
 * Âm thanh Pinky theo ngữ cảnh, đúng ngôn ngữ giao diện (<html lang>). Không cần
 * NextIntlClientProvider; hàm trả về ổn định. Gắn bộ mở khóa audio ở tương tác đầu.
 */
export function useMascotSound() {
  useEffect(armMascotAudio, []);
  return api;
}
