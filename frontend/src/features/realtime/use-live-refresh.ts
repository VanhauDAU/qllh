"use client";
import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { onTopic } from "./bus";
import type { RealtimeTopic } from "./catalog";

/**
 * Màn hình đang mở tự làm mới khi có thông báo liên quan (ADR 0012).
 * - Gộp tín hiệu dồn dập (mặc định 800 ms) thành một lần tải.
 * - Tab ẩn: không tải ngay, để dành tới khi người dùng quay lại tab.
 * - Không dùng cho màn hình đang soạn/nháp (điểm danh, soạn nhật ký): tự tải
 *   lại có thể ghi đè thay đổi chưa lưu.
 */
export function useLiveRefresh(
  topics: readonly RealtimeTopic[],
  refresh: () => unknown,
  {
    enabled = true,
    delayMs = 800,
  }: { enabled?: boolean; delayMs?: number } = {},
) {
  const latest = useRef(refresh);
  useEffect(() => {
    latest.current = refresh;
  });
  const key = topics.join("|");

  useEffect(() => {
    if (!enabled || !key) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let stale = false;
    const run = () => {
      timer = null;
      if (document.visibilityState !== "visible") {
        stale = true;
        return;
      }
      stale = false;
      void latest.current();
    };
    const schedule = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(run, delayMs);
    };
    const onVisible = () => {
      if (stale && document.visibilityState === "visible") schedule();
    };
    const offs = (key.split("|") as RealtimeTopic[]).map((topic) =>
      onTopic(topic, schedule),
    );
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      offs.forEach((off) => off());
      document.removeEventListener("visibilitychange", onVisible);
      if (timer) clearTimeout(timer);
    };
  }, [key, enabled, delayMs]);
}

/** Như `useLiveRefresh` cho trang server component: `router.refresh()`. */
export function useLiveRouterRefresh(
  topics: readonly RealtimeTopic[],
  options?: { enabled?: boolean; delayMs?: number },
) {
  const router = useRouter();
  useLiveRefresh(topics, () => router.refresh(), options);
}

/** Thành phần rỗng để gắn tự làm mới vào trang server component. */
export function LiveRouterRefresh({
  topics,
}: {
  topics: readonly RealtimeTopic[];
}) {
  useLiveRouterRefresh(topics);
  return null;
}
