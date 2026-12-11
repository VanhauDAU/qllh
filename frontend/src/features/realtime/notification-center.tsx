"use client";

import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { silentToast, toast } from "@qllh/ui/components/sonner";
import { apiRequest, useErrorText } from "@/lib/api-client";
import { armMascotAudio } from "../mascot/sound/player";
import { onSignal, useRealtimeStatus } from "./bus";
import {
  kindSpec,
  notificationMessage,
  strongestTone,
  type NotificationItem,
  type NotificationPage,
  type NotificationTone,
} from "./catalog";
import { isPresentingTab, startRealtime } from "./connection";
import { showDesktopNotification } from "./desktop";
import { playNotificationTone } from "./sound";

/**
 * Trung tâm thông báo của cổng giáo viên/học viên (ADR 0012): giữ trang thông
 * báo mới nhất cho chuông, mở kết nối realtime, và khi có thông báo mới thì
 * hiện toast + giọng Pinky (tab đang dùng) hoặc thông báo màn hình máy (tab ẩn).
 */

const LIST_URL = "/api/m02/notifications?limit=20";
/** Gộp các tín hiệu dồn dập (lịch công bố cho nhiều buổi…) thành một lần tải. */
const LOAD_DEBOUNCE_MS = 300;
/** Dự phòng khi mất kết nối realtime (trước đây chuông poll 60 giây). */
const FALLBACK_POLL_MS = 5 * 60_000;
/** Quá số này thì gộp thành một toast/một thông báo tóm tắt. */
const MAX_INDIVIDUAL = 3;

type Center = {
  page: NotificationPage | null;
  failed: boolean;
  live: boolean;
  load: () => Promise<NotificationPage | null>;
  open: (item: Pick<NotificationItem, "id">) => Promise<void>;
  markAll: () => Promise<void>;
  busy: boolean;
  /** Menu chuông mở/đóng (toast tóm tắt có nút "Xem" mở chuông). */
  bellOpen: boolean;
  setBellOpen: (open: boolean) => void;
  message: (item: Pick<NotificationItem, "kind" | "params">) => string;
};

const CenterContext = createContext<Center | null>(null);

export function useNotificationCenter() {
  const center = use(CenterContext);
  if (!center)
    throw new Error("useNotificationCenter must be inside RealtimeProvider");
  return center;
}

export function RealtimeProvider({ children }: { children: React.ReactNode }) {
  const t = useTranslations();
  const format = useFormatter();
  const locale = useLocale();
  const errorText = useErrorText();
  const router = useRouter();
  const status = useRealtimeStatus();
  const [page, setPage] = useState<NotificationPage | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const pending = useRef(new Set<string>());
  const presented = useRef(new Set<string>());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const message = useCallback(
    (item: Pick<NotificationItem, "kind" | "params">) =>
      notificationMessage(
        (key, values) => t(key as never, values as never),
        (date, options) => format.dateTime(date, options as never),
        item,
      ),
    [t, format],
  );

  const load = useCallback(async () => {
    const result = await apiRequest<NotificationPage>(LIST_URL);
    if (result.ok) {
      setPage(result.data);
      setFailed(false);
      return result.data;
    }
    setFailed(true);
    return null;
  }, []);

  const open = useCallback(
    async (item: Pick<NotificationItem, "id">) => {
      setBusy(true);
      const result = await apiRequest<{ href: string | null }>(
        "/api/m02/notifications/read",
        { body: { id: item.id } },
      );
      setBusy(false);
      if (!result.ok) {
        toast.error(errorText(result.code));
        return;
      }
      void load();
      // NOTIFY-005: server kiểm lại quyền rồi mới trả đường dẫn.
      if (result.data.href) router.push(result.data.href);
      else toast.info(t("m02AdmissionsNotifyNoAccess"));
    },
    [errorText, load, router, t],
  );

  const markAll = useCallback(async () => {
    setBusy(true);
    const result = await apiRequest("/api/m02/notifications/read", {
      body: { all: true },
    });
    setBusy(false);
    if (!result.ok) toast.error(errorText(result.code));
    void load();
  }, [errorText, load]);

  // Trình bày thông báo mới: chỉ tab đang dùng, tránh lặp giữa các tab.
  const present = useCallback(
    (items: NotificationItem[]) => {
      const fresh = items.filter(
        (item) => kindSpec(item.kind).tone !== "silent",
      );
      if (!fresh.length || !isPresentingTab()) return;
      const tones: NotificationTone[] = fresh.map(
        (item) => kindSpec(item.kind).tone,
      );
      const summary = t("realtimeNewCount", { count: fresh.length });
      if (document.visibilityState === "visible") {
        if (fresh.length > MAX_INDIVIDUAL)
          silentToast.info(summary, {
            action: {
              label: t("realtimeView"),
              // Mở ở nhịp sau: cú bấm trên toast còn lan tới document và
              // bị menu vừa mở coi là "bấm ra ngoài" rồi đóng ngay.
              onClick: () =>
                setTimeout(() => {
                  setBellOpen(true);
                  void load();
                }, 0),
            },
          });
        else
          for (const item of fresh) {
            const tone = kindSpec(item.kind).tone;
            const show =
              tone === "positive"
                ? silentToast.success
                : tone === "negative"
                  ? silentToast.warning
                  : silentToast.info;
            show(message(item), {
              id: `notification-${item.id}`,
              action: {
                label: t("realtimeOpen"),
                onClick: () => void open(item),
              },
            });
          }
        playNotificationTone(strongestTone(tones));
        return;
      }
      // Tab ẩn: thông báo màn hình máy (nếu người dùng đã bật và cấp quyền).
      const title = t("brand");
      if (fresh.length > MAX_INDIVIDUAL)
        showDesktopNotification({
          tag: "qllh-notifications",
          title,
          body: summary,
          lang: locale,
          onClick: () => undefined,
        });
      else
        for (const item of fresh)
          showDesktopNotification({
            tag: item.id,
            title,
            body: message(item),
            lang: locale,
            onClick: () => void open(item),
          });
    },
    [load, locale, message, open, t],
  );

  const refresh = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      timer.current = null;
      const ids = new Set(pending.current);
      pending.current.clear();
      const data = await load();
      if (!data || !ids.size) return;
      const items = data.items.filter(
        (item) =>
          ids.has(item.id) && !item.readAt && !presented.current.has(item.id),
      );
      items.forEach((item) => presented.current.add(item.id));
      present(items);
    }, LOAD_DEBOUNCE_MS);
  }, [load, present]);

  // Kết nối realtime + mở khóa âm thanh ở lần tương tác đầu.
  useEffect(() => {
    armMascotAudio();
    return startRealtime({
      // Phiên hết hạn/bị thu hồi: tải lại để khung cổng chuyển về đăng nhập.
      onReauth: () => window.location.reload(),
    });
  }, []);

  useEffect(
    () =>
      onSignal((signal) => {
        if (signal.type === "notification") pending.current.add(signal.id);
        refresh();
      }),
    [refresh],
  );

  // Tải lần đầu sau khi gắn (không chặn render khung cổng).
  useEffect(() => {
    const first = setTimeout(() => void load(), 0);
    return () => clearTimeout(first);
  }, [load]);

  // Dự phòng: mất realtime thì vẫn làm mới chuông định kỳ khi tab đang hiện.
  const live = status === "open";
  useEffect(() => {
    if (live) return;
    const poll = setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, FALLBACK_POLL_MS);
    return () => clearInterval(poll);
  }, [live, load]);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const value = useMemo<Center>(
    () => ({
      page,
      failed,
      live,
      load,
      open,
      markAll,
      busy,
      bellOpen,
      setBellOpen,
      message,
    }),
    [page, failed, live, load, open, markAll, busy, bellOpen, message],
  );
  return <CenterContext value={value}>{children}</CenterContext>;
}
