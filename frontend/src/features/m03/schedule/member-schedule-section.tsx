"use client";

import { useId, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import {
  AlertTriangle,
  CalendarArrowDown,
  Paperclip,
  Video,
} from "lucide-react";
import { buttonVariants } from "@qllh/ui/components/button";
import { useErrorText } from "@/lib/api-client";
import { QueryLink } from "@/features/portals/shared/query-link";
import { useLiveRefresh } from "@/features/realtime/use-live-refresh";
import { useApiQuery } from "@/lib/api-query";
import {
  NativeSelect,
  NativeSelectOption,
} from "@qllh/ui/components/native-select";
import { DataPanel } from "@/features/portals/shared/data-panel";
import { PageHeader } from "@/features/portals/shared/page-header";
import { MascotLoader, MascotNotice } from "@/features/mascot";
import type { MemberSectionProps } from "../shared/coming";
import {
  LESSON_KIND_LABEL,
  LESSON_STATUS_LABEL,
  localDateKey,
  useLessonTime,
  type LessonKind,
  type LessonStatus,
} from "./schedule-parts";
import {
  LessonTimeline,
  TimelineFilterBar,
  filterLessons,
  isPastLesson,
  type TimelineFilter,
} from "./lesson-timeline";
import {
  CalendarToolbar,
  NextLessonCard,
  ScheduleCalendar,
  useCalendar,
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

/**
 * Lịch học trong chi tiết một lớp của học viên: dải tóm tắt số buổi, bộ lọc
 * Sắp tới/Đã qua/Tất cả có đếm, dòng thời gian gọn theo tháng (cùng thành phần
 * với tab Lịch học của giáo viên), nút "Vào lớp" khi phòng đã mở.
 */
export function MemberScheduleSection({ membershipId }: MemberSectionProps) {
  const t = useTranslations();
  const errorText = useErrorText();
  const [filter, setFilter] = useState<TimelineFilter>("upcoming");
  // Cache: quay lại tab hiện lịch ngay rồi làm mới ngầm.
  const query = useApiQuery<MemberSchedule>(
    `/api/m03/me/lessons?membershipId=${encodeURIComponent(membershipId)}`,
  );
  // Realtime (ADR 0012): tự tải lại khi có thông báo liên quan.
  useLiveRefresh(["schedule"], () => query.refetch());
  const data = query.data ?? null;
  const error = !data && query.error ? errorText(query.error.code) : null;
  const now = data ? new Date(data.now).getTime() : 0;
  // Cùng URL với tab Tài liệu nên dùng chung cache; lỗi thì bỏ qua huy hiệu.
  const documents = useApiQuery<{
    items: Array<{ lessons: Array<{ id: string }> }>;
  }>(`/api/m04/me/documents?${new URLSearchParams({ membershipId })}`);
  const documentCount = useMemo(() => {
    const count = new Map<string, number>();
    for (const item of documents.data?.items ?? [])
      for (const lesson of item.lessons)
        count.set(lesson.id, (count.get(lesson.id) ?? 0) + 1);
    return count;
  }, [documents.data]);

  const visible = useMemo(
    () => (data ? filterLessons(data.lessons, filter, now) : []),
    [data, filter, now],
  );
  const summary = useMemo(() => {
    const lessons = data?.lessons ?? [];
    const active = lessons.filter((row) => row.status !== "CANCELLED");
    const done = active.filter((row) => isPastLesson(row, now)).length;
    return {
      counts: {
        upcoming: filterLessons(lessons, "upcoming", now).length,
        past: filterLessons(lessons, "past", now).length,
        all: lessons.length,
      },
      stats: [
        { label: t("lessonTimelineStatTotal"), value: active.length },
        { label: t("lessonTimelineStatDone"), value: done },
        { label: t("lessonTimelineStatLeft"), value: active.length - done },
        {
          label: t("lessonTimelineStatCancelled"),
          value: lessons.length - active.length,
        },
      ],
    };
  }, [data, now, t]);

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
      description={
        data.lessons[0]
          ? t("m03ScheduleTimezoneNote", { timezone: data.lessons[0].timezone })
          : undefined
      }
    >
      <dl className="grid grid-cols-2 border-b sm:grid-cols-4 sm:divide-x">
        {summary.stats.map((item) => (
          <div key={item.label} className="px-4 py-3">
            <dt className="text-xs text-muted-foreground">{item.label}</dt>
            <dd className="text-xl font-semibold tabular-nums">{item.value}</dd>
          </div>
        ))}
      </dl>
      <div className="border-b px-4 py-2.5">
        <TimelineFilterBar
          value={filter}
          onChange={setFilter}
          counts={summary.counts}
        />
      </div>
      <LessonTimeline
        key={filter}
        now={now}
        rows={visible.map((row) => ({
          id: row.id,
          code: row.code,
          title: row.title,
          startsAt: row.startsAt,
          endsAt: row.endsAt,
          timezone: row.timezone,
          mode: row.mode,
          place:
            row.mode === "ONLINE"
              ? t("m03ScheduleOnline")
              : row.location || t("m03ScheduleInPerson"),
          status: row.status,
          kind: row.kind,
          note: row.cancelReason,
          badges: (
            <>
              {row.conflict ? (
                <span className="inline-flex items-center gap-1 text-xs text-amber-700 dark:text-amber-300">
                  <AlertTriangle aria-hidden className="size-3" />
                  {t("m03ScheduleStudentConflict")}
                </span>
              ) : null}
              {documentCount.get(row.id) && row.status !== "CANCELLED" ? (
                <QueryLink
                  href={`?tab=tai-lieu&lessonId=${encodeURIComponent(row.id)}`}
                  aria-label={t("lessonTimelineDocuments", {
                    count: documentCount.get(row.id)!,
                  })}
                  title={t("lessonTimelineDocuments", {
                    count: documentCount.get(row.id)!,
                  })}
                  className="relative z-10 inline-flex min-h-6 items-center gap-1 rounded-full bg-primary/10 px-2 text-xs font-medium text-primary transition-colors hover:bg-primary/20 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                >
                  <Paperclip aria-hidden className="size-3" />
                  {documentCount.get(row.id)}
                </QueryLink>
              ) : null}
            </>
          ),
          action: joinable(data, row, now) ? (
            <JoinButton lessonId={row.id} size="sm" />
          ) : undefined,
        }))}
        empty={
          <MascotNotice
            variant="empty"
            density="compact"
            title={t("m03ScheduleStudentEmpty")}
            description={t("m03ScheduleStudentEmptyHint")}
          />
        }
      />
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
 * lịch Tuần/Tháng (màu theo loại buổi, có chú thích), lọc theo lớp, tải `.ics`.
 */
export function StudentScheduleScreen() {
  const t = useTranslations();
  const errorText = useErrorText();
  const time = useLessonTime();
  const week = useCalendar();
  const classFilterId = useId();
  const [classId, setClassId] = useState("");
  // Cache theo khoảng đang xem: quay lại tuần/tháng đã xem hiện ngay; chuyển
  // khoảng giữ lịch cũ trong lúc tải khoảng mới thay vì nháy về khung chờ.
  const calendar = useApiQuery<MemberSchedule>(
    `/api/m03/me/lessons?${new URLSearchParams({
      from: week.range.from.toISOString(),
      to: week.range.to.toISOString(),
    })}`,
    { keepPrevious: true },
  );
  // Realtime (ADR 0012): tự tải lại khi có thông báo liên quan.
  useLiveRefresh(["schedule"], () => calendar.refetch());
  const data = calendar.data ?? null;
  const error = !data && calendar.error ? errorText(calendar.error.code) : null;
  const next =
    useApiQuery<MemberSchedule & { lesson: MemberLesson | null }>(
      "/api/m03/me/lessons/next",
    ).data ?? null;

  const lessons = useMemo(() => data?.lessons ?? [], [data]);
  const classes = useMemo(() => {
    const map = new Map<string, string>();
    for (const row of lessons) map.set(row.classId, row.className);
    return [...map].map(([id, name]) => ({ id, name }));
  }, [lessons]);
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
    cancelled: row.status === "CANCELLED",
    makeup: row.kind === "MAKEUP",
    draft: false,
    href: `/hocvien/lop-hoc/${row.membershipId}?tab=lich-hoc`,
    tags: [
      row.status !== "SCHEDULED" ? t(LESSON_STATUS_LABEL[row.status]) : "",
      row.kind !== "REGULAR" ? t(LESSON_KIND_LABEL[row.kind]) : "",
    ].filter(Boolean),
    warnings: row.conflict
      ? [{ text: t("m03ScheduleStudentConflict") }]
      : undefined,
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
        <CalendarToolbar calendar={week}>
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
        </CalendarToolbar>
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
          <ScheduleCalendar
            calendar={week}
            items={visible.map((row) => toItem(row, data))}
            empty={
              <MascotNotice
                variant="empty"
                density="compact"
                title={
                  week.view === "month"
                    ? t("m03ScheduleMonthEmpty")
                    : t("m03ScheduleWeekEmpty")
                }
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
