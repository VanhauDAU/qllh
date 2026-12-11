"use client";
import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { onTopic } from "./bus";
import type { RealtimeTopic } from "./catalog";

/**
 * Màn hình đang mở tự làm mới khi có thông báo liên quan (ADR 0012).
 * - Gộp tín hiệu dồn dập (mặc định 800 ms) thành một lần tải.
 * - Tab ẩn: không tải ngay, để dành tới khi người dùng quay lại tab.
 * - `enabled = false` (màn hình đang có nháp chưa lưu: điểm danh, nhận xét):
 *   vẫn nghe tín hiệu nhưng KHÔNG tải lại (tránh ghi đè thay đổi chưa lưu);
 *   chỉ ghi nhận "đã lỡ" và tải bù một lần ngay khi bật lại, để dữ liệu không
 *   cũ vô thời hạn.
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
  const enabledRef = useRef(enabled);
  /** Có tín hiệu chưa được tải (tab ẩn hoặc đang tắt vì có nháp). */
  const missed = useRef(false);
  const kick = useRef<() => void>(() => undefined);
  useEffect(() => {
    latest.current = refresh;
  });
  useEffect(() => {
    enabledRef.current = enabled;
    if (enabled && missed.current) kick.current();
  }, [enabled]);
  const key = topics.join("|");

  useEffect(() => {
    if (!key) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const run = () => {
      timer = null;
      if (!enabledRef.current || document.visibilityState !== "visible") {
        missed.current = true;
        return;
      }
      missed.current = false;
      void latest.current();
    };
    const schedule = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(run, delayMs);
    };
    kick.current = schedule;
    const onVisible = () => {
      if (missed.current && document.visibilityState === "visible") schedule();
    };
    const offs = (key.split("|") as RealtimeTopic[]).map((topic) =>
      onTopic(topic, schedule),
    );
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      offs.forEach((off) => off());
      document.removeEventListener("visibilitychange", onVisible);
      if (timer) clearTimeout(timer);
      kick.current = () => undefined;
    };
  }, [key, delayMs]);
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
