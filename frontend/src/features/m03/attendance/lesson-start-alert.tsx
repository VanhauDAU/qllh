"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { toPortalPath } from "@/features/portals/paths";
import { useFormatter, useTranslations } from "next-intl";
import { BellRing, CircleCheck, Clock3 } from "lucide-react";
import { Button } from "@qllh/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@qllh/ui/components/dialog";
import { apiRequest } from "@/lib/api-client";
import {
  playChime,
  readAlertPrefs,
  unlockAudioOnGesture,
} from "./lesson-alert-prefs";
import { isAttendanceLessonPage } from "./links";
import { isLessonPage, lessonHref } from "@/features/teaching/links";

type AlertLesson = {
  id: string;
  classId: string;
  code: string;
  title: string | null;
  startsAt: string;
  endsAt: string;
  timezone: string;
  classroom: { name: string; course: { name: string } };
};
type AlertData = { now: string; lessons: AlertLesson[] };

const POLL_MS = 5 * 60_000;
const TICK_MS = 10_000;
const SEEN_KEY = "qllh:attendance-alerts";
const KEEP_MS = 2 * 86_400_000;

type Seen = Record<string, { state: "alerted" | "dismissed"; at: number }>;

function readSeen(): Seen {
  try {
    return JSON.parse(window.localStorage.getItem(SEEN_KEY) ?? "{}") as Seen;
  } catch {
    return {};
  }
}
function writeSeen(id: string, state: "alerted" | "dismissed") {
  const now = Date.now();
  const seen = Object.fromEntries(
    Object.entries(readSeen()).filter(([, v]) => now - v.at < KEEP_MS),
  );
  seen[id] = { state, at: now };
  try {
    window.localStorage.setItem(SEEN_KEY, JSON.stringify(seen));
  } catch {
    // Không lưu được: hộp nhắc có thể hiện lại sau khi tải lại trang.
  }
}

/**
 * Hộp nhắc điểm danh lúc vào học, gắn trong khung cổng giáo viên: tải các buổi
 * sắp/đang diễn ra chưa điểm danh, đến giờ bắt đầu thì hiện hộp nhắc, phát âm
 * báo và gửi thông báo hệ thống (nếu giáo viên đã cho phép) khi tab đang ẩn.
 * Mỗi buổi chỉ reo một lần trên một trình duyệt; đóng hộp thì không hiện lại.
 */
export function LessonStartAlert() {
  const t = useTranslations();
  const format = useFormatter();
  const router = useRouter();
  const pathname = toPortalPath("teacher", usePathname());
  const [lessons, setLessons] = useState<AlertLesson[]>([]);
  const [current, setCurrent] = useState<AlertLesson | null>(null);
  const offset = useRef(0);
  const openButtonRef = useRef<HTMLButtonElement>(null);

  const load = useCallback(async () => {
    const result = await apiRequest<AlertData>("/api/m03/attendance/alerts");
    if (!result.ok) return;
    // Bù lệch đồng hồ máy so với máy chủ để reo đúng giờ bắt đầu.
    offset.current = new Date(result.data.now).getTime() - Date.now();
    setLessons(result.data.lessons);
  }, []);

  useEffect(() => {
    const remove = unlockAudioOnGesture();
    const first = setTimeout(() => void load(), 0);
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") void load();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      remove();
      clearTimeout(first);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [load]);

  const notify = useCallback(
    (lesson: AlertLesson) => {
      if (readAlertPrefs().sound) playChime();
      if (
        typeof Notification === "undefined" ||
        Notification.permission !== "granted" ||
        (document.visibilityState === "visible" && document.hasFocus())
      )
        return;
      try {
        const note = new Notification(
          t("m03AttendanceAlertTitle", { name: lesson.classroom.name }),
          {
            body: t("m03AttendanceAlertBody"),
            tag: `lesson-start-${lesson.id}`,
            icon: "/brand/logo-compact.png",
            requireInteraction: true,
          },
        );
        note.onclick = () => {
          window.focus();
          writeSeen(lesson.id, "dismissed");
          router.push(lessonHref(lesson.id));
          note.close();
        };
      } catch {
        // Một số trình duyệt di động chỉ cho thông báo qua service worker.
      }
    },
    [router, t],
  );

  const tick = useCallback(() => {
    const now = Date.now() + offset.current;
    const seen = readSeen();
    const due = lessons.filter(
      (l) =>
        new Date(l.startsAt).getTime() <= now &&
        new Date(l.endsAt).getTime() > now &&
        seen[l.id]?.state !== "dismissed" &&
        !isLessonPage(pathname, l.id) &&
        !isAttendanceLessonPage(
          pathname,
          new URLSearchParams(window.location.search),
          l.classId,
          l.id,
        ),
    );
    const fresh = due.filter((l) => !seen[l.id]);
    for (const l of fresh) writeSeen(l.id, "alerted");
    if (fresh[0]) notify(fresh[0]);
    setCurrent(due[0] ?? null);
  }, [lessons, notify, pathname]);

  useEffect(() => {
    tick();
    const timer = setInterval(tick, TICK_MS);
    // Hẹn thêm đúng lúc buổi gần nhất bắt đầu để không trễ tới 10 giây.
    const now = Date.now() + offset.current;
    const next = lessons
      .map((l) => new Date(l.startsAt).getTime() - now)
      .filter((ms) => ms > 0)
      .sort((a, b) => a - b)[0];
    const exact =
      next !== undefined && next < 2 ** 31 - 1
        ? setTimeout(tick, next + 50)
        : undefined;
    return () => {
      clearInterval(timer);
      clearTimeout(exact);
    };
  }, [lessons, tick]);

  function dismiss() {
    if (current) writeSeen(current.id, "dismissed");
    setCurrent(null);
  }
  function open() {
    if (!current) return;
    writeSeen(current.id, "dismissed");
    setCurrent(null);
    router.push(lessonHref(current.id));
  }

  const time = (iso: string, zone: string) =>
    format.dateTime(new Date(iso), { timeStyle: "short", timeZone: zone });

  return (
    <Dialog open={!!current} onOpenChange={(next) => !next && dismiss()}>
      {current && (
        <DialogContent
          closeLabel={t("modalClose")}
          initialFocus={openButtonRef}
          className="max-h-[calc(100dvh-2rem)] grid-cols-1 grid-rows-[minmax(0,1fr)_auto] gap-6 rounded-3xl px-6 pt-9 pb-6 text-center sm:max-w-md sm:px-8 sm:pb-8"
        >
          <div
            className="overflow-y-auto overscroll-contain focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
            tabIndex={0}
          >
            <div className="relative mx-auto mb-5 grid size-28 place-items-center">
              <span
                aria-hidden
                className="absolute inset-0 rounded-full bg-primary/10 motion-safe:animate-ping motion-safe:[animation-duration:2s]"
              />
              <span
                aria-hidden
                className="absolute inset-0 rounded-full bg-primary/10"
              />
              <span className="relative grid size-20 place-items-center rounded-full bg-primary/15">
                <BellRing
                  aria-hidden
                  className="size-9 text-primary motion-safe:animate-[qllh-bell-ring_1.6s_ease-in-out_infinite]"
                />
              </span>
            </div>
            <DialogTitle className="text-xl leading-snug font-bold text-balance wrap-anywhere sm:text-2xl">
              {t("m03AttendanceAlertTitle", { name: current.classroom.name })}
            </DialogTitle>
            <DialogDescription className="mt-2 text-sm sm:text-base">
              {t("m03AttendanceAlertBody")}
            </DialogDescription>
            <p className="mt-4 flex flex-col items-center gap-2 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-1 font-medium text-foreground tabular-nums">
                <Clock3 aria-hidden className="size-3.5 shrink-0" />
                {time(current.startsAt, current.timezone)} –{" "}
                {time(current.endsAt, current.timezone)}
              </span>
              <span className="self-stretch wrap-anywhere">
                {current.classroom.course.name} · {current.code}
                {current.title ? ` · ${current.title}` : ""}
              </span>
            </p>
          </div>
          <Button
            ref={openButtonRef}
            size="lg"
            className="h-12 w-full rounded-xl text-base font-semibold shadow-sm"
            onClick={open}
          >
            <CircleCheck aria-hidden className="size-5" />
            {t("teachOpenLesson")}
          </Button>
        </DialogContent>
      )}
    </Dialog>
  );
}
