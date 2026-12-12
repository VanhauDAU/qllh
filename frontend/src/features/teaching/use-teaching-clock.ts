"use client";
import { useEffect, useRef, useState } from "react";
import { lessonOpenForRecords } from "@qllh/domain/client";
import type { TeacherLesson } from "@/features/m03/schedule/schedule-parts";

/** Đồng hồ hiển thị theo giờ server; đến mốc mở, hỏi lại hai nguồn trạng thái. */
export function useTeachingClock(
  lesson: TeacherLesson,
  initialNow: number,
  serverNow: string | undefined,
  receivedAt: number,
  online: boolean,
  reloadRecords: () => unknown,
) {
  const [base] = useState(() => ({ server: initialNow, client: Date.now() }));
  const [tick, setTick] = useState(base.client);
  const lastStart = useRef<string | null>(null);
  const offset = serverNow
    ? Date.parse(serverNow) - receivedAt
    : base.server - base.client;
  const now = Math.max(tick, receivedAt) + offset;

  useEffect(() => {
    const update = () => setTick(Date.now());
    const interval = window.setInterval(update, 15_000);
    const start = Date.parse(lesson.startsAt);
    const delay = start - (Date.now() + offset);
    const timer =
      delay > 0 && delay < 2 ** 31 - 1
        ? window.setTimeout(update, delay + 50)
        : undefined;
    document.addEventListener("visibilitychange", update);
    return () => {
      window.clearInterval(interval);
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, [lesson.startsAt, offset]);

  useEffect(() => {
    if (
      !online ||
      lesson.status !== "SCHEDULED" ||
      !lessonOpenForRecords(lesson, new Date(now)) ||
      lastStart.current === lesson.startsAt
    )
      return;
    lastStart.current = lesson.startsAt;
    // Nếu ma trận vừa tải sau giờ bắt đầu, bảng nhận xét vẫn có thể đã tải trước mốc.
    void reloadRecords();
  }, [lesson, now, online, reloadRecords]);

  return now;
}
