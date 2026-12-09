"use client";

import { useCallback, useEffect, useId, useMemo, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { AlertTriangle, CalendarArrowDown, MapPin, Video } from "lucide-react";
import { Button, buttonVariants } from "@qllh/ui/components/button";
import { cn } from "@qllh/ui/lib/utils";
import { apiRequest, useErrorText } from "@/lib/api-client";
import {
  NativeSelect,
  NativeSelectOption,
} from "@qllh/ui/components/native-select";
import { DataPanel } from "@/features/portals/shared/data-panel";
import { PageHeader } from "@/features/portals/shared/page-header";
import { MascotLoader, MascotNotice } from "@/features/mascot";
import type { MemberSectionProps } from "../shared/coming";
import {
  LessonKindBadge,
  LessonStatusBadge,
  groupByDay,
  localDateKey,
  useLessonTime,
  type LessonKind,
  type LessonStatus,
} from "./schedule-parts";
import {
  NextLessonCard,
  WeekCalendar,
  WeekToolbar,
  useWeek,
  type CalendarItem,
} from "./schedule-week";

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

/** Mở được nút "Vào lớp" lúc này không (khung giờ do cấu hình M03). */
function joinable(schedule: MemberSchedule, lesson: MemberLesson, now: number) {
  const start = new Date(lesson.startsAt).getTime();
  const end = new Date(lesson.endsAt).getTime();
  return (
    lesson.status === "SCHEDULED" &&
    lesson.mode === "ONLINE" &&
    now >= start - schedule.joinOpenBeforeMinutes * 60_000 &&
    now <= end + schedule.joinCloseAfterMinutes * 60_000
  );
}

/**
 * Lịch học tổng của học viên (mọi lớp): buổi tiếp theo + nút vào lớp,
 * lịch tuần 7 cột/danh sách, lọc theo lớp, tải `.ics`.
 */
export function StudentScheduleScreen() {
  const t = useTranslations();
  const errorText = useErrorText();
  const time = useLessonTime();
  const week = useWeek();
  const classFilterId = useId();
  const [classId, setClassId] = useState("");
  const [data, setData] = useState<MemberSchedule | null>(null);
  const [next, setNext] = useState<
    (MemberSchedule & { lesson: MemberLesson | null }) | null
  >(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const params = new URLSearchParams({
      from: week.range.from.toISOString(),
      to: week.range.to.toISOString(),
    });
    const result = await apiRequest<MemberSchedule>(
      `/api/m03/me/lessons?${params}`,
    );
    if (result.ok) {
      setData(result.data);
      setError(null);
    } else setError(errorText(result.code));
  }, [week.range, errorText]);

  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    void apiRequest<MemberSchedule & { lesson: MemberLesson | null }>(
      "/api/m03/me/lessons/next",
    ).then((result) => {
      if (result.ok) setNext(result.data);
    });
  }, []);

  const lessons = useMemo(() => data?.lessons ?? [], [data]);
  const classes = useMemo(() => {
    const map = new Map<string, string>();
    for (const row of lessons) map.set(row.classId, row.className);
    return [...map].map(([id, name]) => ({ id, name }));
  }, [lessons]);
  const toneOf = (id: string) =>
    Math.max(
      0,
      classes.findIndex((item) => item.id === id),
    );
  const visible = lessons.filter((row) => !classId || row.classId === classId);

  const toItem = (
    row: MemberLesson,
    schedule: MemberSchedule,
  ): CalendarItem => ({
    id: row.id,
    dateKey: localDateKey(row.startsAt, row.timezone),
    startsAt: row.startsAt,
    endsAt: row.endsAt,
    timeLabel: `${time.time(row.startsAt, row.timezone)}–${time.time(row.endsAt, row.timezone)}`,
    title: row.className,
    subtitle: row.title || row.code,
    mode: row.mode,
    place:
      row.mode === "ONLINE"
        ? t("m03ScheduleOnline")
        : row.location || t("m03ScheduleInPerson"),
    tone: toneOf(row.classId),
    cancelled: row.status === "CANCELLED",
    draft: false,
    href: `/hocvien/lop-hoc/${row.membershipId}`,
    badge:
      row.status !== "SCHEDULED" || row.kind !== "REGULAR" || row.conflict ? (
        <>
          {row.status !== "SCHEDULED" ? (
            <LessonStatusBadge status={row.status} />
          ) : null}
          <LessonKindBadge kind={row.kind} />
          {row.conflict ? (
            <span className="inline-flex items-center gap-1 text-xs text-amber-700 dark:text-amber-300">
              <AlertTriangle aria-hidden className="size-3" />
              {t("m03ScheduleStudentConflict")}
            </span>
          ) : null}
        </>
      ) : undefined,
    action: joinable(schedule, row, Date.now()) ? (
      <JoinButton lessonId={row.id} size="sm" />
    ) : undefined,
  });

  return (
    <>
      <PageHeader
        title={t("navStudySchedule")}
        description={t("m03ScheduleStudentHint")}
        actions={
          <a
            href="/api/m03/me/calendar.ics"
            download
            className={buttonVariants({ variant: "outline" })}
          >
            <CalendarArrowDown aria-hidden />
            {t("m03ScheduleDownloadIcs")}
          </a>
        }
      />
      {next?.lesson ? (
        <NextLessonCard
          item={toItem(next.lesson, next)}
          action={
            joinable(next, next.lesson, Date.now()) ? (
              <JoinButton lessonId={next.lesson.id} />
            ) : next.lesson.mode === "ONLINE" ? (
              <p className="max-w-48 text-xs text-muted-foreground">
                {t("m03ScheduleJoinOpensAt", {
                  minutes: next.joinOpenBeforeMinutes,
                })}
              </p>
            ) : null
          }
        />
      ) : null}
      <DataPanel>
        <WeekToolbar week={week}>
          {classes.length > 1 ? (
            <div className="grid gap-1">
              <label
                htmlFor={classFilterId}
                className="text-xs font-medium text-muted-foreground"
              >
                {t("m03ScheduleClass")}
              </label>
              <NativeSelect
                id={classFilterId}
                size="sm"
                value={classId}
                onChange={(event) => setClassId(event.target.value)}
              >
                <NativeSelectOption value="">
                  {t("m03ScheduleAllClasses")}
                </NativeSelectOption>
                {classes.map((item) => (
                  <NativeSelectOption key={item.id} value={item.id}>
                    {item.name}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
          ) : null}
        </WeekToolbar>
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
          <WeekCalendar
            week={week}
            items={visible.map((row) => toItem(row, data))}
            empty={
              <MascotNotice
                variant="empty"
                density="compact"
                title={t("m03ScheduleWeekEmpty")}
                description={t("m03ScheduleStudentEmptyHint")}
              />
            }
          />
        )}
      </DataPanel>
    </>
  );
}

function JoinButton({
  lessonId,
  size = "default",
}: {
  lessonId: string;
  size?: "sm" | "default";
}) {
  const t = useTranslations();
  return (
    <a
      href={`/api/m03/lessons/${lessonId}/join`}
      target="_blank"
      rel="noopener noreferrer"
      className={buttonVariants({ size })}
    >
      <Video aria-hidden />
      {t("m03ScheduleJoin")}
    </a>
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
