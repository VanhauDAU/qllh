"use client";

import { useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import {
  CircleCheckIcon,
  InfoIcon,
  Loader2Icon,
  OctagonXIcon,
  TriangleAlertIcon,
} from "lucide-react";
import {
  toast as sonnerToast,
  Toaster as Sonner,
  type ToasterProps,
} from "sonner";

/**
 * Theme của ứng dụng đặt class `dark` trên <html> (Sáng/Tối/Theo thiết bị),
 * nên toast đọc trực tiếp class đó thay vì dùng next-themes.
 */
function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["class"],
  });
  return () => observer.disconnect();
}
const readTheme = (): "dark" | "light" =>
  document.documentElement.classList.contains("dark") ? "dark" : "light";

const noopSubscribe = () => () => {};

/**
 * Toast nổi ở góc trên bên phải: không chen vào bố cục form.
 *
 * Toaster được portal thẳng vào <body>, ngang hàng với portal của Dialog/
 * Sheet/AlertDialog/Menu. Nếu để trong cây ứng dụng, nó bị nhốt trong
 * stacking context của `.root` (`isolation: isolate`), nên mọi popup gắn ở
 * cuối <body> đều phủ lên toast dù z-index của Sonner rất cao. Dialog modal
 * của base-ui chỉ đóng khi bấm vào chính backdrop của nó và vẫn giữ vùng
 * `aria-live`, nên toast vẫn đọc được, bấm/đóng được khi popup đang mở.
 */
function Toaster({ toastOptions, ...props }: ToasterProps) {
  const theme = useSyncExternalStore(
    subscribe,
    readTheme,
    (): "dark" | "light" => "light",
  );
  // Chỉ portal sau khi hydrate (server không có document.body).
  const mounted = useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
  if (!mounted) return null;
  return createPortal(
    <Sonner
      theme={theme}
      position="top-right"
      // Nằm ngay dưới header để không che nút giao diện/ngôn ngữ/tài khoản.
      offset={{ top: 76, right: 16 }}
      mobileOffset={{ top: 68, right: 12, left: 12 }}
      closeButton
      richColors
      className="toaster group"
      icons={{
        success: <CircleCheckIcon className="size-4" />,
        info: <InfoIcon className="size-4" />,
        warning: <TriangleAlertIcon className="size-4" />,
        error: <OctagonXIcon className="size-4" />,
        loading: <Loader2Icon className="size-4 animate-spin" />,
      }}
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
          "--border-radius": "var(--radius)",
        } as React.CSSProperties
      }
      toastOptions={{
        ...toastOptions,
        classNames: { toast: "font-sans", ...toastOptions?.classNames },
      }}
      {...props}
    />,
    document.body,
  );
}

/*
 * Âm báo nhỏ khi hiện toast, tạo bằng Web Audio (không cần tệp âm thanh hay
 * thư viện). Thành công: hai nốt đi lên; lỗi: hai nốt trầm đi xuống; còn lại:
 * một nốt. Âm lượng thấp, không phát khi tab đang ẩn, gộp các toast liên tiếp.
 */
type ChimeKind = "success" | "error" | "warning" | "info";
const NOTES: Record<ChimeKind, { freq: number[]; wave: OscillatorType }> = {
  success: { freq: [880, 1318.5], wave: "sine" },
  error: { freq: [392, 311.1], wave: "triangle" },
  warning: { freq: [659.3, 523.3], wave: "triangle" },
  info: { freq: [987.8], wave: "sine" },
};
let audio: AudioContext | null = null;
let lastChime = 0;
let chimeEnabled = true;

/**
 * Bật/tắt tiếng toast. Frontend đồng bộ từ cài đặt âm thanh trên thiết bị
 * (features/sound/prefs) — package UI không đọc storage trực tiếp.
 */
function setToastSoundEnabled(enabled: boolean) {
  chimeEnabled = enabled;
}

function chime(kind: ChimeKind) {
  if (!chimeEnabled || typeof window === "undefined" || document.hidden)
    return;
  const now = performance.now();
  if (now - lastChime < 250) return;
  lastChime = now;
  try {
    audio ??= new AudioContext();
    if (audio.state === "suspended") void audio.resume();
    const { freq, wave } = NOTES[kind];
    freq.forEach((frequency, index) => {
      const start = audio!.currentTime + index * 0.09;
      const oscillator = audio!.createOscillator();
      const gain = audio!.createGain();
      oscillator.type = wave;
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.05, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.16);
      oscillator.connect(gain).connect(audio!.destination);
      oscillator.start(start);
      oscillator.stop(start + 0.18);
    });
  } catch {
    // Trình duyệt không hỗ trợ hoặc chặn âm thanh: bỏ qua, toast vẫn hiện.
  }
}

function withChime<T extends (...args: never[]) => unknown>(
  kind: ChimeKind,
  show: T,
): T {
  return ((...args: Parameters<T>) => {
    chime(kind);
    return show(...args);
  }) as T;
}

/** Giống `toast` của Sonner, kèm âm báo theo loại thông báo. */
const toast = Object.assign(withChime("info", sonnerToast), sonnerToast, {
  success: withChime("success", sonnerToast.success),
  error: withChime("error", sonnerToast.error),
  warning: withChime("warning", sonnerToast.warning),
  info: withChime("info", sonnerToast.info),
}) as typeof sonnerToast;

/**
 * Toast không kèm tiếng: dùng khi đã có âm báo riêng (thông báo realtime phát
 * giọng Pinky — ADR 0012), tránh hai âm chồng nhau.
 */
const silentToast = sonnerToast;

export { Toaster, toast, silentToast, setToastSoundEnabled };
