"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { useFormatter, useTimeZone, useTranslations } from "next-intl";
import { Button } from "@qllh/ui/components/button";
import { Dialog, DialogContent, DialogTitle } from "@qllh/ui/components/dialog";
import { cn } from "@qllh/ui/lib/utils";
import { useQueryNavigate } from "@/features/portals/shared/query-link";
import type {
  GridLesson,
  GridMatrix,
} from "@/features/m03/attendance/grid/grid-logic";
import { feedbackHref } from "./links";
import type { ClassFeedbackSummary } from "./types";

type DotStatus = "done" | "pending" | "none" | "upcoming" | "cancelled";
type View = "list" | "week";

const DOT: Record<DotStatus, string> = {
  done: "bg-emerald-500",
  pending: "bg-amber-500",
  none: "border border-muted-foreground/60",
  upcoming: "bg-muted-foreground/25",
  cancelled: "bg-muted-foreground/25",
};
const LABEL = {
  done: "m04FbDotDone",
  pending: "m04FbDotPending",
  none: "m04FbDotNone",
  upcoming: "m04FbDotUpcoming",
  cancelled: "m04FbDotCancelled",
} as const;
const LEGEND: DotStatus[] = ["done", "pending", "none", "upcoming"];
const DAY = 86_400_000;

type Item = { lesson: GridLesson; index: number; status: DotStatus };

/** Khóa ngày `YYYY-MM-DD` theo múi giờ hiển thị. */
function dayKey(iso: string, timeZone: string) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(iso));
}
/** Ngày (UTC nửa đêm) ứng với khóa ngày — chỉ dùng để tính tuần/thứ. */
const keyDate = (key: string) => new Date(`${key}T00:00:00Z`);
/** Thứ trong tuần, thứ Hai = 0. */
const weekdayOf = (key: string) => (keyDate(key).getUTCDay() + 6) % 7;
const shiftKey = (key: string, days: number) =>
  new Date(keyDate(key).getTime() + days * DAY).toISOString().slice(0, 10);

/**
 * ‹ Buổi ▾ › — bấm vào tên buổi mở hộp “Chuyển tới buổi học” (Danh sách /
 * Theo tuần). Buổi xếp theo thời gian tăng dần; chấm màu cho biết buổi đã gửi
 * đủ / còn dở / chưa nhận xét.
 */
export function LessonPicker({
  classId,
  matrix,
  lesson,
  summary,
}: {
  classId: string;
  matrix: GridMatrix;
  lesson: GridLesson;
  summary: ClassFeedbackSummary | null;
}) {
  const t = useTranslations();
  const format = useFormatter();
  const navigate = useQueryNavigate();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<View>("list");
  const lessons = matrix.lessons;
  const position = lessons.findIndex((item) => item.id === lesson.id);

  const items = useMemo<Item[]>(() => {
    const byLesson = new Map(
      summary?.lessons.map((row) => [row.lessonId, row]),
    );
    const status = (item: GridLesson, i: number): DotStatus => {
      if (item.state === "cancelled") return "cancelled";
      if (item.state === "upcoming") return "upcoming";
      const eligible = matrix.rows.filter(
        (row) => row.cells[i]?.eligible,
      ).length;
      const row = byLesson.get(item.id);
      if (row && eligible && row.sent >= eligible && !row.sendable)
        return "done";
      if (row && (row.rated || row.sent)) return "pending";
      return "none";
    };
    return lessons
      .map((item, index) => ({
        lesson: item,
        index,
        status: status(item, index),
      }))
      .sort((a, b) => a.lesson.startsAt.localeCompare(b.lesson.startsAt));
  }, [lessons, matrix.rows, summary]);

  const go = (target: GridLesson | undefined) => {
    if (!target || target.state !== "open") return;
    setOpen(false);
    if (target.id !== lesson.id)
      navigate(feedbackHref(classId, target.id), { replace: true });
  };
  const openBefore = lessons
    .slice(0, position)
    .reverse()
    .find((item) => item.state === "open");
  const openAfter = lessons
    .slice(position + 1)
    .find((item) => item.state === "open");
  const current =
    items.find((item) => item.lesson.id === lesson.id)?.status ?? "none";

  return (
    <div className="flex min-w-0 items-center gap-1">
      <Button
        variant="ghost"
        size="icon-lg"
        aria-label={t("m04FbPrevLesson")}
        disabled={!openBefore}
        onClick={() => go(openBefore)}
      >
        <ChevronLeft aria-hidden />
      </Button>
      <button
        type="button"
        aria-label={t("m04FbLessonPicker")}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className="flex min-h-11 min-w-0 items-center gap-2 rounded-lg px-2 text-left hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
      >
        <span
          aria-hidden
          className={cn("size-2.5 shrink-0 rounded-full", DOT[current])}
        />
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold">
            {lesson.code}
            {lesson.title ? ` · ${lesson.title}` : ""}
          </span>
          <span className="block text-xs text-muted-foreground">
            {format.dateTime(new Date(lesson.startsAt), {
              weekday: "short",
              day: "numeric",
              month: "numeric",
            })}
          </span>
        </span>
        <ChevronDown
          aria-hidden
          className="size-4 shrink-0 text-muted-foreground"
        />
      </button>
      <Button
        variant="ghost"
        size="icon-lg"
        aria-label={t("m04FbNextLesson")}
        disabled={!openAfter}
        onClick={() => go(openAfter)}
      >
        <ChevronRight aria-hidden />
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          closeLabel={t("modalClose")}
          className="flex max-h-[min(85dvh,46rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-xl"
        >
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b px-4 py-3 pr-12">
            <DialogTitle className="text-base font-semibold">
              {t("m04FbJumpTitle")}
            </DialogTitle>
            <div
              role="group"
              aria-label={t("m04FbViewLabel")}
              className="flex rounded-lg bg-muted p-0.5 sm:ml-auto"
            >
              {(["list", "week"] as const).map((key) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={view === key}
                  onClick={() => setView(key)}
                  className={cn(
                    "min-h-8 rounded-md px-3 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring",
                    view === key &&
                      "bg-background text-foreground shadow-xs dark:bg-card",
                  )}
                >
                  {t(key === "list" ? "m04FbViewList" : "m04FbViewWeek")}
                </button>
              ))}
            </div>
          </div>

          <PickerBody
            view={view}
            items={items}
            currentId={lesson.id}
            onPick={go}
          />

          <div className="flex flex-wrap gap-x-4 gap-y-1 border-t px-4 py-2.5 text-xs text-muted-foreground">
            {LEGEND.map((key) => (
              <span key={key} className="inline-flex items-center gap-1.5">
                <span
                  aria-hidden
                  className={cn("size-2 rounded-full", DOT[key])}
                />
                {t(LABEL[key])}
              </span>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Vùng cuộn của hộp chọn buổi; mở ra là cuộn tới buổi đang xem. */
function PickerBody({
  view,
  items,
  currentId,
  onPick,
}: {
  view: View;
  items: Item[];
  currentId: string;
  onPick: (lesson: GridLesson) => void;
}) {
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      body.current
        ?.querySelector<HTMLElement>('[aria-current="true"]')
        ?.scrollIntoView({ block: "center" });
    });
    return () => cancelAnimationFrame(frame);
  }, [view]);
  return (
    <div
      ref={body}
      className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
    >
      {view === "list" ? (
        <ListView items={items} currentId={currentId} onPick={onPick} />
      ) : (
        <WeekView items={items} currentId={currentId} onPick={onPick} />
      )}
    </div>
  );
}

type ViewProps = {
  items: Item[];
  currentId: string;
  onPick: (lesson: GridLesson) => void;
};

function ListView({ items, currentId, onPick }: ViewProps) {
  const t = useTranslations();
  const format = useFormatter();
  const timeZone = useTimeZone() ?? "UTC";
  const today = dayKey(new Date().toISOString(), timeZone);
  return (
    <ol className="space-y-0.5 p-2">
      {items.map(({ lesson, status }) => {
        const isCurrent = lesson.id === currentId;
        const disabled = lesson.state !== "open";
        const start = new Date(lesson.startsAt);
        return (
          <li key={lesson.id}>
            <button
              type="button"
              disabled={disabled}
              aria-current={isCurrent ? "true" : undefined}
              onClick={() => onPick(lesson)}
              className={cn(
                "flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm transition-colors focus-visible:outline-2 focus-visible:outline-ring",
                isCurrent ? "bg-primary/10 text-foreground" : "hover:bg-muted",
                disabled && "cursor-default opacity-55 hover:bg-transparent",
              )}
            >
              <span
                aria-hidden
                className={cn("size-2.5 shrink-0 rounded-full", DOT[status])}
              />
              <span className="w-14 shrink-0 font-semibold tabular-nums">
                {lesson.code}
              </span>
              <span className="min-w-0 flex-1 truncate text-muted-foreground">
                {lesson.state === "cancelled"
                  ? t("m04FbDotCancelled")
                  : lesson.title}
              </span>
              {dayKey(lesson.startsAt, timeZone) === today ? (
                <span className="shrink-0 rounded-full bg-primary/15 px-2 py-0.5 text-[11px] font-medium text-primary">
                  {t("m04FbToday")}
                </span>
              ) : null}
              <span className="shrink-0 text-right text-xs text-muted-foreground tabular-nums">
                {format.dateTime(start, {
                  weekday: "short",
                  day: "numeric",
                  month: "numeric",
                })}
                <span className="hidden sm:inline">
                  {" · "}
                  {format.dateTime(start, {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
              </span>
              <span className="sr-only">{t(LABEL[status])}</span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

/** Mỗi tuần (bắt đầu thứ Hai) một hàng 7 ô; chỉ hiện tuần có buổi học. */
function WeekView({ items, currentId, onPick }: ViewProps) {
  const t = useTranslations();
  const format = useFormatter();
  const timeZone = useTimeZone() ?? "UTC";
  const today = dayKey(new Date().toISOString(), timeZone);
  const weeks = useMemo(() => {
    const map = new Map<string, Map<string, Item[]>>();
    for (const item of items) {
      const key = dayKey(item.lesson.startsAt, timeZone);
      const monday = shiftKey(key, -weekdayOf(key));
      const week = map.get(monday) ?? new Map<string, Item[]>();
      week.set(key, [...(week.get(key) ?? []), item]);
      map.set(monday, week);
    }
    return [...map.entries()].map(([monday, days]) => ({ monday, days }));
  }, [items, timeZone]);
  const utc = (
    key: string,
    options: {
      day?: "numeric";
      month?: "numeric";
      year?: "numeric";
      weekday?: "short";
    },
  ) => format.dateTime(keyDate(key), { ...options, timeZone: "UTC" });
  // 1/1/2024 là thứ Hai: lấy tên 7 thứ theo ngôn ngữ đang dùng.
  const weekdays = Array.from({ length: 7 }, (_, i) =>
    utc(shiftKey("2024-01-01", i), { weekday: "short" }),
  );

  return (
    <div className="px-2 pb-3 sm:px-3">
      <div className="sticky top-0 z-10 grid grid-cols-7 gap-1 bg-popover pt-2 pb-1 text-center text-[11px] font-medium text-muted-foreground">
        {weekdays.map((name) => (
          <span key={name}>{name}</span>
        ))}
      </div>
      <div className="space-y-3">
        {weeks.map(({ monday, days }) => (
          <section
            key={monday}
            aria-label={t("m04FbWeekOf", {
              range: `${utc(monday, { day: "numeric", month: "numeric" })} – ${utc(shiftKey(monday, 6), { day: "numeric", month: "numeric" })}`,
            })}
          >
            <h3 className="px-1 pb-1 text-xs font-medium text-muted-foreground">
              {utc(monday, { day: "numeric", month: "numeric" })} –{" "}
              {utc(shiftKey(monday, 6), {
                day: "numeric",
                month: "numeric",
                year: "numeric",
              })}
            </h3>
            <div className="grid grid-cols-7 gap-1">
              {Array.from({ length: 7 }, (_, i) => {
                const key = shiftKey(monday, i);
                const dayItems = days.get(key) ?? [];
                return (
                  <div
                    key={key}
                    className={cn(
                      "flex min-h-16 flex-col items-stretch gap-1 rounded-lg border border-transparent bg-muted/40 p-1",
                      key === today && "border-primary/40 bg-primary/5",
                    )}
                  >
                    <span
                      className={cn(
                        "text-center text-[11px] tabular-nums text-muted-foreground",
                        key === today && "font-semibold text-primary",
                      )}
                    >
                      {utc(key, { day: "numeric" })}
                    </span>
                    {dayItems.map(({ lesson, status }) => {
                      const isCurrent = lesson.id === currentId;
                      const disabled = lesson.state !== "open";
                      return (
                        <button
                          key={lesson.id}
                          type="button"
                          disabled={disabled}
                          aria-current={isCurrent ? "true" : undefined}
                          aria-label={`${lesson.code} · ${format.dateTime(new Date(lesson.startsAt), { weekday: "long", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" })} · ${t(LABEL[status])}`}
                          onClick={() => onPick(lesson)}
                          className={cn(
                            "flex min-h-9 flex-col items-center justify-center gap-0.5 rounded-md border bg-card px-0.5 text-[11px] font-semibold tabular-nums shadow-xs transition-colors focus-visible:outline-2 focus-visible:outline-ring sm:flex-row sm:gap-1 sm:text-xs",
                            isCurrent
                              ? "border-primary bg-primary/10 text-foreground"
                              : "hover:bg-muted",
                            disabled &&
                              "cursor-default opacity-55 shadow-none hover:bg-card",
                            lesson.state === "cancelled" && "line-through",
                          )}
                        >
                          <span
                            aria-hidden
                            className={cn(
                              "size-2 shrink-0 rounded-full",
                              DOT[status],
                            )}
                          />
                          {lesson.code}
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
