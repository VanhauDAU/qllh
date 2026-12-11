"use client";

import { useMemo } from "react";
import { useFormatter, useTranslations } from "next-intl";
import {
  ArrowRight,
  CalendarDays,
  ChevronRight,
  ClipboardCheck,
  MapPin,
  MessageSquareText,
  MessageSquareHeart,
  NotebookPen,
  UserRoundX,
  Video,
  type LucideIcon,
} from "lucide-react";
import { buttonVariants } from "@qllh/ui/components/button";
import { Skeleton } from "@qllh/ui/components/skeleton";
import { cn } from "@qllh/ui/lib/utils";
import { useApiQuery } from "@/lib/api-query";
import { QueryLink } from "@/features/portals/shared/query-link";
import { MARKS, MARK_STYLE, type Mark } from "../attendance/status";
import type { MemberLesson } from "../schedule/member-schedule-section";
import { useLessonTime } from "../schedule/schedule-parts";

type Schedule = {
  now: string;
  joinOpenBeforeMinutes: number;
  joinCloseAfterMinutes: number;
  lessons: MemberLesson[];
};
type Result = {
  id: string;
  lessonId: string;
  status: Mark;
  voidedAt: string | null;
  eligible: boolean;
};

const UPCOMING_LIMIT = 4;

/**
 * Tab Tổng quan trong lớp của học viên: buổi tiếp theo (vào lớp một chạm),
 * chuyên cần và tiến độ buổi học, lối tắt tới các tab. Dùng chung cache URL
 * với tab Lịch học/Chuyên cần nên chuyển tab không tải lại.
 */
export function StudentClassOverview({
  membershipId,
  active,
}: {
  membershipId: string;
  active: boolean;
}) {
  const t = useTranslations();
  const format = useFormatter();
  const time = useLessonTime();
  const id = encodeURIComponent(membershipId);
  const schedule =
    useApiQuery<Schedule>(`/api/m03/me/lessons?membershipId=${id}`).data ??
    null;
  const results =
    useApiQuery<Result[]>(`/api/m03/me/attendance?membershipId=${id}`).data ??
    null;

  const summary = useMemo(() => {
    if (!schedule) return null;
    const now = new Date(schedule.now).getTime();
    const closeAfter = schedule.joinCloseAfterMinutes * 60_000;
    const live = schedule.lessons.filter((row) => row.status !== "CANCELLED");
    const upcoming = schedule.lessons.filter(
      (row) =>
        row.status === "SCHEDULED" &&
        new Date(row.endsAt).getTime() + closeAfter > now,
    );
    const done = live.filter(
      (row) =>
        row.status === "COMPLETED" || new Date(row.endsAt).getTime() <= now,
    ).length;
    return { now, upcoming, done, total: live.length };
  }, [schedule]);

  const attendance = useMemo(() => {
    if (!results || !schedule) return null;
    const cancelled = new Set(
      schedule.lessons
        .filter((row) => row.status === "CANCELLED")
        .map((row) => row.id),
    );
    const valid = results.filter(
      (row) => !row.voidedAt && row.eligible && !cancelled.has(row.lessonId),
    );
    const counts = Object.fromEntries(
      MARKS.map((mark) => [
        mark,
        valid.filter((row) => row.status === mark).length,
      ]),
    ) as Record<Mark, number>;
    const attended = counts.PRESENT + counts.LATE;
    return {
      counts,
      total: valid.length,
      rate: valid.length ? attended / valid.length : null,
    };
  }, [results, schedule]);

  const joinable = (row: MemberLesson) => {
    if (!schedule || !summary) return false;
    const start = new Date(row.startsAt).getTime();
    const end = new Date(row.endsAt).getTime();
    return (
      row.status === "SCHEDULED" &&
      row.mode === "ONLINE" &&
      summary.now >= start - schedule.joinOpenBeforeMinutes * 60_000 &&
      summary.now <= end + schedule.joinCloseAfterMinutes * 60_000
    );
  };

  const next = summary?.upcoming[0] ?? null;
  const later = summary?.upcoming.slice(1, UPCOMING_LIMIT) ?? [];
  const range = (row: MemberLesson) =>
    `${time.time(row.startsAt, row.timezone)}–${time.time(row.endsAt, row.timezone)}`;
  const place = (row: MemberLesson) =>
    row.mode === "ONLINE"
      ? t("m03ScheduleOnline")
      : row.location || t("m03ScheduleInPerson");

  const shortcuts: { tab: string; icon: LucideIcon; label: string }[] = [
    ...(active
      ? [
          {
            tab: "bao-vang",
            icon: UserRoundX,
            label: t("studentClassShortcutAbsence"),
          },
        ]
      : []),
    {
      tab: "chuong-trinh",
      icon: NotebookPen,
      label: t("m02ClassroomsTabProgram"),
    },
    {
      tab: "nhan-xet",
      icon: MessageSquareHeart,
      label: t("m02ClassroomsTabFeedback"),
    },
    ...(active
      ? [
          {
            tab: "yeu-cau",
            icon: MessageSquareText,
            label: t("studentClassShortcutRequest"),
          },
        ]
      : []),
  ];

  return (
    <div className="grid gap-4 lg:grid-cols-3 lg:items-start">
      <Card
        className="lg:col-span-2"
        title={t("studentClassUpcomingTitle")}
        aside={
          <QueryLink
            href="?tab=lich-hoc"
            className={buttonVariants({ variant: "ghost", size: "sm" })}
          >
            {t("studentClassViewSchedule")}
            <ChevronRight aria-hidden />
          </QueryLink>
        }
      >
        {!summary ? (
          <Skeleton className="h-28" />
        ) : next ? (
          <div className="grid gap-3">
            <div className="flex flex-col gap-3 rounded-xl border bg-linear-to-br from-primary/12 via-primary/5 to-transparent p-4 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold tracking-wide text-primary uppercase">
                  {summary.now >= new Date(next.startsAt).getTime()
                    ? t("m03ScheduleLiveNow")
                    : format.relativeTime(new Date(next.startsAt), summary.now)}
                </p>
                <p className="truncate font-semibold">
                  {next.title || next.code}
                </p>
                <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5">
                    <CalendarDays aria-hidden className="size-4" />
                    {time.day(next.startsAt, next.timezone)} ·{" "}
                    <span className="tabular-nums">{range(next)}</span>
                  </span>
                  <span className="inline-flex min-w-0 items-center gap-1.5">
                    {next.mode === "ONLINE" ? (
                      <Video aria-hidden className="size-4 shrink-0" />
                    ) : (
                      <MapPin aria-hidden className="size-4 shrink-0" />
                    )}
                    <span className="truncate">{place(next)}</span>
                  </span>
                </p>
              </div>
              {joinable(next) ? (
                <a
                  href={`/api/m03/lessons/${encodeURIComponent(next.id)}/join`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={cn(buttonVariants(), "min-h-11")}
                >
                  <Video aria-hidden />
                  {t("m03ScheduleJoin")}
                </a>
              ) : next.mode === "ONLINE" ? (
                <p className="max-w-48 text-xs text-muted-foreground sm:text-right">
                  {t("m03ScheduleJoinOpensAt", {
                    minutes: schedule!.joinOpenBeforeMinutes,
                  })}
                </p>
              ) : null}
            </div>
            {later.length ? (
              <ul className="grid gap-1.5">
                {later.map((row) => (
                  <li
                    key={row.id}
                    className="flex items-center gap-3 rounded-lg px-2 py-1.5 text-sm hover:bg-muted/60"
                  >
                    <span className="w-36 shrink-0 truncate text-muted-foreground first-letter:uppercase">
                      {time.day(row.startsAt, row.timezone)}
                    </span>
                    <span className="w-24 shrink-0 font-medium tabular-nums">
                      {range(row)}
                    </span>
                    <span className="min-w-0 flex-1 truncate">
                      {row.title || row.code}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <CalendarDays aria-hidden className="size-5 shrink-0" />
            {t("studentClassNoUpcoming")}
          </p>
        )}
      </Card>

      <Card
        className="lg:row-span-2"
        title={t("m03StudentClassTabAttendance")}
        aside={
          <QueryLink
            href="?tab=chuyen-can"
            aria-label={t("studentClassViewAttendance")}
            className={buttonVariants({ variant: "ghost", size: "icon-sm" })}
          >
            <ArrowRight aria-hidden />
          </QueryLink>
        }
      >
        {!attendance ? (
          <Skeleton className="h-40" />
        ) : attendance.total === 0 ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <ClipboardCheck aria-hidden className="size-5 shrink-0" />
            {t("studentClassNoAttendance")}
          </p>
        ) : (
          <div className="grid gap-4">
            <div className="grid gap-2">
              <p className="flex items-baseline gap-2">
                <span className="text-3xl font-semibold tabular-nums">
                  {format.number(attendance.rate ?? 0, {
                    style: "percent",
                    maximumFractionDigits: 0,
                  })}
                </span>
                <span className="text-sm text-muted-foreground">
                  {t("studentClassAttendanceOf", { count: attendance.total })}
                </span>
              </p>
              <div
                aria-hidden
                className="flex h-2.5 overflow-hidden rounded-full bg-muted"
              >
                {MARKS.map((mark) =>
                  attendance.counts[mark] ? (
                    <span
                      key={mark}
                      className={MARK_STYLE[mark].solid}
                      style={{
                        width: `${(attendance.counts[mark] / attendance.total) * 100}%`,
                      }}
                    />
                  ) : null,
                )}
              </div>
            </div>
            <ul className="grid gap-1.5">
              {MARKS.map((mark) => {
                const Icon = MARK_STYLE[mark].icon;
                return (
                  <li
                    key={mark}
                    className="flex items-center gap-2.5 rounded-lg px-1 py-1 text-sm"
                  >
                    <Icon
                      aria-hidden
                      className={cn("size-4", MARK_STYLE[mark].text)}
                    />
                    <span className="flex-1">{t(MARK_STYLE[mark].key)}</span>
                    <span className="font-semibold tabular-nums">
                      {attendance.counts[mark]}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </Card>

      <Card title={t("studentClassProgress")}>
        {!summary ? (
          <Skeleton className="h-16" />
        ) : summary.total === 0 ? (
          <p className="text-sm text-muted-foreground">
            {t("studentClassNoLessons")}
          </p>
        ) : (
          <div className="grid gap-2">
            <p className="flex items-baseline gap-2">
              <span className="text-2xl font-semibold tabular-nums">
                {summary.done}/{summary.total}
              </span>
              <span className="text-sm text-muted-foreground">
                {t("studentClassLessonsDone")}
              </span>
            </p>
            <div
              role="progressbar"
              aria-label={t("studentClassProgress")}
              aria-valuemin={0}
              aria-valuemax={summary.total}
              aria-valuenow={summary.done}
              className="h-2 overflow-hidden rounded-full bg-muted"
            >
              <span
                className="block h-full rounded-full bg-primary"
                style={{
                  width: `${Math.max(2, (summary.done / summary.total) * 100)}%`,
                }}
              />
            </div>
            <p className="text-xs text-muted-foreground">
              {t("studentClassLessonsLeft", {
                count: summary.total - summary.done,
              })}
            </p>
          </div>
        )}
      </Card>

      <Card title={t("studentClassShortcuts")}>
        <ul className="grid grid-cols-2 gap-2">
          {shortcuts.map((item) => (
            <li key={item.tab}>
              <QueryLink
                href={`?tab=${item.tab}`}
                className="flex min-h-16 flex-col justify-center gap-1.5 rounded-xl border bg-background px-3 py-2.5 text-sm font-medium transition-colors outline-none hover:border-primary/40 hover:bg-primary/5 focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <item.icon aria-hidden className="size-4 text-primary" />
                {item.label}
              </QueryLink>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

function Card({
  title,
  aside,
  className,
  children,
}: {
  title: string;
  aside?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section
      className={cn(
        "rounded-xl border bg-card p-4 text-card-foreground shadow-xs sm:p-5",
        className,
      )}
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-base font-semibold">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}
