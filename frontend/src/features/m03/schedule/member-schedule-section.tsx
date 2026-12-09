"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import {
  AlertTriangle,
  CalendarArrowDown,
  ChevronLeft,
  ChevronRight,
  MapPin,
  Video,
} from "lucide-react";
import { Button, buttonVariants } from "@qllh/ui/components/button";
import { cn } from "@qllh/ui/lib/utils";
import { apiRequest, useErrorText } from "@/lib/api-client";
import { DataPanel } from "@/features/portals/shared/data-panel";
import { MascotLoader, MascotNotice } from "@/features/mascot";
import type { MemberSectionProps } from "../shared/coming";
import {
  LessonKindBadge,
  LessonStatusBadge,
  groupByDay,
  useLessonTime,
  type LessonKind,
  type LessonStatus,
} from "./schedule-parts";

/** Buổi học như học viên thấy (danh sách trắng — không có link họp). */
export type MemberLesson = {
  id: string;
  code: string;
  classId: string;
  classCode: string;
  className: string;
  workspaceName: string;
  membershipId: string;
  title: string | null;
  startsAt: string;
  endsAt: string;
  timezone: string;
  mode: "ONLINE" | "IN_PERSON";
  location: string | null;
  hasMeetingLink: boolean;
  plan: string | null;
  kind: LessonKind;
  status: LessonStatus;
  cancelReason: string | null;
  conflict: boolean;
};

type MemberSchedule = {
  now: string;
  joinOpenBeforeMinutes: number;
  joinCloseAfterMinutes: number;
  lessons: MemberLesson[];
};

const DAY = 86_400_000;

/** Lịch học trong chi tiết một lớp của học viên. */
export function MemberScheduleSection({ membershipId }: MemberSectionProps) {
  const t = useTranslations();
  const errorText = useErrorText();
  const [data, setData] = useState<MemberSchedule | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showPast, setShowPast] = useState(false);

  useEffect(() => {
    let alive = true;
    void apiRequest<MemberSchedule>(
      `/api/m03/me/lessons?membershipId=${encodeURIComponent(membershipId)}`,
    ).then((result) => {
      if (!alive) return;
      if (result.ok) setData(result.data);
      else setError(errorText(result.code));
    });
    return () => {
      alive = false;
    };
  }, [membershipId, errorText]);

  const lessons = useMemo(() => {
    if (!data) return [];
    const now = new Date(data.now).getTime();
    const past = (row: MemberLesson) => new Date(row.endsAt).getTime() <= now;
    return showPast
      ? data.lessons.filter(past).reverse()
      : data.lessons.filter((row) => !past(row));
  }, [data, showPast]);

  if (error)
    return (
      <MascotNotice
        variant="error"
        density="compact"
        title={t("error")}
        description={error}
      />
    );
  if (!data) return <MascotLoader active layout="block" />;

  return (
    <DataPanel
      title={t("m03ScheduleStudentTitle")}
      actions={
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setShowPast((v) => !v)}
        >
          {showPast
            ? t("m03ScheduleFilterUpcoming")
            : t("m03ScheduleFilterPast")}
        </Button>
      }
    >
      <MemberLessonList schedule={data} lessons={lessons} showClass={false} />
    </DataPanel>
  );
}

/** Lịch học tổng của học viên (mọi lớp), xem theo tuần, có tải `.ics`. */
export function StudentScheduleScreen() {
  const t = useTranslations();
  const errorText = useErrorText();
  const time = useLessonTime();
  const [weekOffset, setWeekOffset] = useState(0);
  const [data, setData] = useState<MemberSchedule | null>(null);
  const [error, setError] = useState<string | null>(null);

  const range = useMemo(() => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const from = new Date(start.getTime() + weekOffset * 7 * DAY);
    return { from, to: new Date(from.getTime() + 7 * DAY) };
  }, [weekOffset]);

  const load = useCallback(async () => {
    const params = new URLSearchParams({
      from: range.from.toISOString(),
      to: range.to.toISOString(),
    });
    const result = await apiRequest<MemberSchedule>(
      `/api/m03/me/lessons?${params}`,
    );
    if (result.ok) {
      setData(result.data);
      setError(null);
    } else setError(errorText(result.code));
  }, [range, errorText]);

  useEffect(() => {
    void load();
  }, [load]);

  const viewerTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return (
    <DataPanel
      title={t("m03ScheduleWeekOf", {
        from: time.day(range.from.toISOString(), viewerTz),
        to: time.day(
          new Date(range.to.getTime() - DAY).toISOString(),
          viewerTz,
        ),
      })}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="icon-sm"
            aria-label={t("m03SchedulePrevWeek")}
            onClick={() => setWeekOffset((v) => v - 1)}
          >
            <ChevronLeft aria-hidden />
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={weekOffset === 0}
            onClick={() => setWeekOffset(0)}
          >
            {t("m03ScheduleThisWeek")}
          </Button>
          <Button
            variant="outline"
            size="icon-sm"
            aria-label={t("m03ScheduleNextWeek")}
            onClick={() => setWeekOffset((v) => v + 1)}
          >
            <ChevronRight aria-hidden />
          </Button>
          <a
            href="/api/m03/me/calendar.ics"
            download
            className={buttonVariants({ variant: "ghost", size: "sm" })}
          >
            <CalendarArrowDown aria-hidden />
            {t("m03ScheduleDownloadIcs")}
          </a>
        </div>
      }
    >
      {error ? (
        <div className="p-4">
          <MascotNotice
            variant="error"
            density="compact"
            title={t("error")}
            description={error}
          />
        </div>
      ) : !data ? (
        <MascotLoader active layout="block" />
      ) : (
        <MemberLessonList schedule={data} lessons={data.lessons} showClass />
      )}
    </DataPanel>
  );
}

function MemberLessonList({
  schedule,
  lessons,
  showClass,
}: {
  schedule: MemberSchedule;
  lessons: MemberLesson[];
  showClass: boolean;
}) {
  const t = useTranslations();
  const time = useLessonTime();
  if (lessons.length === 0)
    return (
      <div className="p-4">
        <MascotNotice
          variant="empty"
          density="compact"
          title={t("m03ScheduleStudentEmpty")}
          description={t("m03ScheduleStudentEmptyHint")}
        />
      </div>
    );
  const now = new Date(schedule.now).getTime();
  return (
    <ol className="divide-y">
      {groupByDay(lessons).map((group) => (
        <li key={group.key} className="grid gap-2 px-4 py-3">
          <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            {time.day(group.first.startsAt, group.first.timezone)}
          </h3>
          <ul className="grid gap-2">
            {group.items.map((lesson) => {
              const start = new Date(lesson.startsAt).getTime();
              const end = new Date(lesson.endsAt).getTime();
              const open =
                lesson.status === "SCHEDULED" &&
                lesson.mode === "ONLINE" &&
                now >= start - schedule.joinOpenBeforeMinutes * 60_000 &&
                now <= end + schedule.joinCloseAfterMinutes * 60_000;
              const Icon = lesson.mode === "ONLINE" ? Video : MapPin;
              return (
                <li
                  key={lesson.id}
                  className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border px-3 py-2"
                >
                  <span className="w-24 text-sm font-medium tabular-nums">
                    {time.time(lesson.startsAt, lesson.timezone)}–
                    {time.time(lesson.endsAt, lesson.timezone)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2 text-sm">
                      {showClass ? (
                        <Link
                          href={`/hocvien/lop-hoc/${lesson.membershipId}`}
                          className="font-medium hover:underline"
                        >
                          {lesson.className}
                        </Link>
                      ) : null}
                      <span
                        className={cn(
                          lesson.status === "CANCELLED" && "line-through",
                        )}
                      >
                        {lesson.title || lesson.code}
                      </span>
                      <LessonKindBadge kind={lesson.kind} />
                    </span>
                    <span className="flex items-center gap-1 text-xs text-muted-foreground">
                      <Icon aria-hidden className="size-3" />
                      {lesson.mode === "ONLINE"
                        ? t("m03ScheduleOnline")
                        : lesson.location || t("m03ScheduleInPerson")}
                      {lesson.conflict ? (
                        <span className="ml-2 inline-flex items-center gap-1 text-amber-700 dark:text-amber-300">
                          <AlertTriangle aria-hidden className="size-3" />
                          {t("m03ScheduleStudentConflict")}
                        </span>
                      ) : null}
                    </span>
                  </span>
                  {lesson.status !== "SCHEDULED" ? (
                    <LessonStatusBadge status={lesson.status} />
                  ) : null}
                  {open ? (
                    <a
                      href={`/api/m03/lessons/${lesson.id}/join`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={buttonVariants({ size: "sm" })}
                    >
                      <Video aria-hidden />
                      {t("m03ScheduleJoin")}
                    </a>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </li>
      ))}
    </ol>
  );
}
