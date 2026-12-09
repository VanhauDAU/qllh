"use client";
import { useEffect, useState } from "react";

export type LoadingPhase = "idle" | "pending" | "shown" | "long";

export interface DelayedLoadingOptions {
  /** Không hiện gì nếu xong trước mốc này (mặc định 200ms). */
  delayMs?: number;
  /** Sau mốc này báo "vẫn đang xử lý" (mặc định 10s). */
  longAfterMs?: number;
}

/**
 * Vòng đời loader (đặc tả mục 7): pending → đợi delay → shown → long.
 * Không tạo độ trễ giả: khi `active` về false, ẩn ngay và hủy timer.
 */
export function useDelayedLoading(
  active: boolean,
  { delayMs = 200, longAfterMs = 10_000 }: DelayedLoadingOptions = {},
): LoadingPhase {
  const [phase, setPhase] = useState<LoadingPhase>(active ? "pending" : "idle");
  const [prevActive, setPrevActive] = useState(active);
  if (prevActive !== active) {
    setPrevActive(active);
    setPhase(active ? "pending" : "idle");
  }
  useEffect(() => {
    if (!active) return;
    const show = setTimeout(() => setPhase("shown"), delayMs);
    const long = setTimeout(
      () => setPhase("long"),
      Math.max(longAfterMs, delayMs),
    );
    return () => {
      clearTimeout(show);
      clearTimeout(long);
    };
  }, [active, delayMs, longAfterMs]);
  return phase;
}
