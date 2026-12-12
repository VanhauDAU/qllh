"use client";
import { useEffect, useRef, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { BookMarked, Clock, Eye, LockKeyhole } from "lucide-react";
import type { ProgramContentStatus } from "@qllh/domain/client";
import { cn } from "@qllh/ui/lib/utils";
import { OVERVIEW, rowClass } from "./program-list";
import { useProgramTime } from "./publication/use-program-time";
import type { MemberLesson, MemberProgram } from "./types";

const ICON = {
  OPEN: Eye,
  LOCKED: LockKeyhole,
  SCHEDULED: Clock,
  WAITING_COMPLETION: Clock,
  WAITING_PROCESSING: Clock,
} satisfies Record<ProgramContentStatus, unknown>;

/** "Có nội dung / Dự kiến mở… / Chưa mở": biểu tượng và chữ, không chỉ màu. */
export function ContentStatus({
  lesson,
  className,
}: {
  lesson: Pick<MemberLesson, "contentStatus" | "releaseAt" | "timezone">;
  className?: string;
}) {
  const t = useTranslations();
  const time = useProgramTime(lesson.timezone);
  const { contentStatus: status, releaseAt } = lesson;
  const Icon = ICON[status];
  return (
    <span
      className={cn(
        "inline-flex min-w-0 items-center gap-1 text-xs font-medium",
        status === "OPEN" ? "text-primary" : "text-muted-foreground",
        className,
      )}
    >
      <Icon aria-hidden className="size-3.5 shrink-0" />
      <span className="truncate">
        {status === "SCHEDULED" && releaseAt
          ? t("m04PubMineState_SCHEDULED", { time: time.short(releaseAt) })
          : t(`m04PubMineState_${status === "SCHEDULED" ? "LOCKED" : status}`)}
      </span>
    </span>
  );
}

/** Buổi đã diễn ra theo LỊCH; không nói gì về chuyên cần của học viên. */
export const lessonHeld = (
  lesson: Pick<MemberLesson, "status" | "endsAt">,
  now: number,
) => lesson.status === "COMPLETED" || Date.parse(lesson.endsAt) <= now;

/**
 * Lộ trình các buổi của học viên: mọi buổi đã có trên lịch, kể cả buổi chưa mở
 * nội dung. Dùng cho cột trái (máy tính) và trang Tổng quát (điện thoại).
 */
export function ProgramRoadmap({
  lessons,
  selected,
  onSelect,
  withOverview = false,
}: {
  lessons: MemberProgram["lessons"];
  selected: string;
  onSelect: (id: string) => void;
  withOverview?: boolean;
}) {
  const t = useTranslations();
  const format = useFormatter();
  const ref = useRef<HTMLUListElement>(null);
  const [now] = useState(() => Date.now());
  useEffect(() => {
    if (withOverview)
      ref.current
        ?.querySelector<HTMLElement>("[aria-current='true']")
        ?.scrollIntoView({ block: "nearest" });
  }, [selected, withOverview]);
  return (
    <ul
      ref={ref}
      className="grid min-h-0 flex-1 content-start gap-0.5 overflow-y-auto p-1.5"
    >
      {withOverview ? (
        <li>
          <button
            type="button"
            aria-current={selected === OVERVIEW ? "true" : undefined}
            onClick={() => onSelect(OVERVIEW)}
            className={rowClass(selected === OVERVIEW)}
          >
            <span
              aria-hidden
              className="grid size-10 shrink-0 place-items-center rounded-md border bg-background"
            >
              <BookMarked className="size-4" />
            </span>
            <span className="grid min-w-0 flex-1 gap-0.5">
              <span className="truncate font-medium">
                {t("m04ProgramOverview")}
              </span>
              <span className="truncate text-xs text-muted-foreground">
                {t("m04ProgramStudentOverviewHint")}
              </span>
            </span>
          </button>
        </li>
      ) : null}
      {lessons.map((lesson) => {
        const date = (options: {
          weekday?: "short";
          day?: "numeric";
          month?: "numeric";
        }) =>
          format.dateTime(new Date(lesson.startsAt), {
            ...options,
            timeZone: lesson.timezone,
          });
        return (
          <li key={lesson.id}>
            <button
              type="button"
              aria-current={selected === lesson.id ? "true" : undefined}
              onClick={() => onSelect(lesson.id)}
              className={rowClass(selected === lesson.id)}
            >
              <span
                aria-hidden
                className="grid w-10 shrink-0 justify-items-center rounded-md border bg-background py-1 leading-none"
              >
                <span className="text-[10px] text-muted-foreground uppercase">
                  {date({ weekday: "short" })}
                </span>
                <span className="mt-0.5 text-xs font-semibold tabular-nums">
                  {date({ day: "numeric", month: "numeric" })}
                </span>
              </span>
              <span className="grid min-w-0 flex-1 gap-0.5">
                <span className="truncate font-medium">
                  {lesson.publishedTitle ||
                    lesson.title ||
                    t("m04ProgramLessonCode", { code: lesson.code })}
                </span>
                <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                  <span className="shrink-0">
                    {t(
                      lessonHeld(lesson, now)
                        ? "m04PubMineDone"
                        : "m04PubMineUpcoming",
                    )}
                  </span>
                  <span aria-hidden>·</span>
                  <ContentStatus lesson={lesson} />
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
