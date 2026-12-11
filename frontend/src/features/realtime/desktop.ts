"use client";
import { getSoundPref, setSoundPref } from "../sound/prefs";

/**
 * Thông báo trên màn hình máy (Notification API) khi trang đang mở nhưng tab
 * ẩn — không phải Web Push (ADR 0012). Mặc định tắt; chỉ xin quyền khi người
 * dùng bấm bật. Nội dung chỉ là câu thông báo đã dịch (không link họp, không
 * dữ liệu nhạy cảm — NOTIFY-011); bấm vào mở qua API đã kiểm quyền.
 */

export type DesktopPermission = NotificationPermission | "unsupported";

export function desktopPermission(): DesktopPermission {
  if (typeof window === "undefined" || !("Notification" in window))
    return "unsupported";
  return Notification.permission;
}

/** Bật/tắt; bật lần đầu thì xin quyền. Trả quyền hiện tại sau thao tác. */
export async function setDesktopNotifications(
  enabled: boolean,
): Promise<DesktopPermission> {
  if (!enabled) {
    setSoundPref("desktop", false);
    return desktopPermission();
  }
  let permission = desktopPermission();
  if (permission === "unsupported") return permission;
  if (permission === "default")
    permission = await Notification.requestPermission().catch(
      () => "denied" as const,
    );
  setSoundPref("desktop", permission === "granted");
  return permission;
}

export function desktopNotificationsActive() {
  return getSoundPref("desktop") && desktopPermission() === "granted";
}

export function showDesktopNotification({
  tag,
  title,
  body,
  lang,
  onClick,
}: {
  tag: string;
  title: string;
  body: string;
  lang?: string;
  onClick: () => void;
}) {
  if (!desktopNotificationsActive()) return null;
  try {
    const notification = new Notification(title, {
      body,
      tag,
      lang,
      icon: "/icon.png",
    });
    notification.onclick = () => {
      window.focus();
      notification.close();
      onClick();
    };
    return notification;
  } catch {
    // Một số trình duyệt di động chỉ cho phép qua service worker: bỏ qua.
    return null;
  }
}
