"use client";
import { playMascotCue } from "../mascot/sound/player";
import type { MascotCue } from "../mascot/sound/cues";
import type { NotificationTone } from "./catalog";

/**
 * Âm báo thông báo bằng giọng Pinky (chủ dự án chọn 11/12/2026). Dùng chung
 * bộ phát Pinky (tệp MP3 đã chuẩn hóa độ to −18 LUFS) nên mọi thiết bị nghe
 * như nhau; kênh `notifications` có công tắc riêng.
 * - Một chùm thông báo chỉ phát một clip theo mức cao nhất (catalog.strongestTone).
 * - Giãn tối thiểu 4 giây giữa hai lần báo để không ồn khi có nhiều thông báo.
 * - Giữ quy tắc của player: chưa tương tác với trang hoặc tab ẩn thì im lặng.
 */

export const NOTIFICATION_CUES: Record<
  Exclude<NotificationTone, "silent">,
  MascotCue
> = {
  info: "notifyInfo",
  important: "notifyImportant",
  positive: "notifyPositive",
  negative: "notifyNegative",
};

export const NOTIFICATION_SOUND_GAP_MS = 4_000;

let lastPlayed = -Infinity;

/** Phát âm báo; trả `false` khi bỏ qua (im lặng hoặc còn trong khoảng giãn). */
export function playNotificationTone(
  tone: NotificationTone,
  now = performance.now(),
): boolean {
  if (tone === "silent") return false;
  if (now - lastPlayed < NOTIFICATION_SOUND_GAP_MS) return false;
  lastPlayed = now;
  void playMascotCue(NOTIFICATION_CUES[tone], undefined, "notifications");
  return true;
}

/** Nghe thử một mức (nút trong cài đặt) — bỏ qua khoảng giãn. */
export function previewNotificationTone(
  tone: Exclude<NotificationTone, "silent">,
) {
  return playMascotCue(NOTIFICATION_CUES[tone], undefined, "notifications");
}

/** Chỉ dùng trong kiểm thử. */
export function resetNotificationSoundForTest() {
  lastPlayed = -Infinity;
}
