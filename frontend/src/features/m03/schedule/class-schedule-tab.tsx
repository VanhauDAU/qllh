"use client";

import { Fragment, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import {
  CalendarOff,
  CalendarPlus,
  CalendarRange,
  MoreHorizontal,
  Send,
} from "lucide-react";
import { Button } from "@qllh/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@qllh/ui/components/dropdown-menu";
import { toast } from "@qllh/ui/components/sonner";
import { cn } from "@qllh/ui/lib/utils";
import { apiRequest, useErrorText } from "@/lib/api-client";
import { useApiQuery } from "@/lib/api-query";
import { DataPanel } from "@/features/portals/shared/data-panel";
import { MascotLoader, MascotNotice } from "@/features/mascot";
import type { ClassTabProps } from "../shared/coming";
import { holidayLookup, type Holiday } from "./holidays-editor";
import { LessonDetailDialog } from "./lesson-detail-dialog";
import { LessonDialog, type LessonDialogMode } from "./lesson-dialog";
import { RecurrenceDialog } from "./recurrence-dialog";
import {
  DESTRUCTIVE,
  lessonActions,
  useLessonActionLabel,
  useLessonActions,
  type LessonAction,
} from "./lesson-actions";
import {
  LessonTimeline,
  TimelineFilterBar,
  filterLessons,
  type TimelineFilter,
} from "./lesson-timeline";
import { HolidayBadge, type TeacherLesson } from "./schedule-parts";

type ClassLessons = {
  classStatus: string;
  timezone: string;
  now: string;
  lessons: TeacherLesson[];
  holidays: Holiday[];
  stats: {
    planned: number | null;
    scheduled: number;
    completed: number;
    cancelled: number;
    makeup: number;
    drafts: number;
    overdue: number;
  };
};

/**
 * Tab Lịch học của lớp (giáo viên): thống kê số buổi, danh sách theo ngày,
 * tạo lịch lặp/buổi lẻ, công bố, sửa, hủy/bù/khôi phục, hoàn thành/mở lại,
 * xóa nháp (mục 8.11, SCHEDULE-001–047). Buổi rơi vào ngày nghỉ được gắn
 * nhãn và nhắc ở đầu tab; không tự hủy (Q08). Bấm một buổi mở cùng hộp chi
 * tiết với trang Lịch dạy (ghi chú, tài liệu buổi, nhật ký, điểm danh).
 */
export function ClassScheduleTab({
  classId,
  readOnly,
  classCode,
  className,
  planned,
  plannedAction,
}: ClassTabProps & {
  /** Mã và tên lớp, hiện ở đầu hộp chi tiết buổi. */
  classCode: string;
  className: string;
  /** Tóm tắt lịch dự kiến của lớp (M02), hiện cạnh thống kê. */
  planned?: React.ReactNode;
  plannedAction?: React.ReactNode;
}) {
  const t = useTranslations();
  const errorText = useErrorText();
  const [filter, setFilter] = useState<TimelineFilter>("upcoming");
  const [recurrenceOpen, setRecurrenceOpen] = useState(false);
  const [lessonMode, setLessonMode] = useState<LessonDialogMode | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Cache: quay lại tab Lịch học hiện danh sách buổi ngay rồi làm mới ngầm.
  const lessons = useApiQuery<ClassLessons>(
    `/api/m03/classes/${classId}/lessons`,
  );
  const data = lessons.data ?? null;
  const error = !data && lessons.error ? errorText(lessons.error.code) : null;
  const load = () => lessons.refetch();
  const actions = useLessonActions({
    now: data ? new Date(data.now).getTime() : 0,
    onChanged: () => void load(),
  });

  const now = data ? new Date(data.now).getTime() : 0;
  const visible = useMemo(
    () => (data ? filterLessons(data.lessons, filter, now) : []),
    [data, filter, now],
  );
  const counts = useMemo(
    () => ({
      upcoming: data ? filterLessons(data.lessons, "upcoming", now).length : 0,
      past: data ? filterLessons(data.lessons, "past", now).length : 0,
      all: data?.lessons.length ?? 0,
    }),
    [data, now],
  );

  const holidayOf = useMemo(() => holidayLookup(data?.holidays ?? []), [data]);
  // Buổi sắp tới còn hiệu lực rơi vào ngày nghỉ: việc giáo viên cần xem lại.
  const onHoliday = useMemo(() => {
    if (!data) return 0;
    const now = new Date(data.now).getTime();
    return data.lessons.filter(
      (row) =>
        (row.status === "SCHEDULED" || row.status === "DRAFT") &&
        new Date(row.endsAt).getTime() > now &&
        holidayOf.has(row.localOrigin.localDate),
    ).length;
  }, [data, holidayOf]);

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

  // Lớp nháp vẫn soạn được buổi nháp; chỉ công bố khi lớp đang hoạt động.
  const editable =
    !readOnly &&
    (data.classStatus === "ACTIVE" || data.classStatus === "DRAFT");
  const canPublish = editable && data.classStatus === "ACTIVE";
  // Cùng điều kiện với trang Lịch dạy: server nhận điểm danh khi lớp
  // `ACTIVE`/`COMPLETED`.
  const canTakeAttendance =
    data.classStatus === "ACTIVE" || data.classStatus === "COMPLETED";
  // Đọc lại từ dữ liệu mới nhất để hộp chi tiết cập nhật sau mỗi thao tác.
  const selected = selectedId
    ? (data.lessons.find((row) => row.id === selectedId) ?? null)
    : null;
  const drafts = data.lessons.filter((row) => row.status === "DRAFT");

  async function publishAll() {
    const result = await apiRequest<{ published: number }>(
      "/api/m03/lessons/publish",
      {
        body: {
          lessons: drafts.slice(0, 200).map((row) => ({
            id: row.id,
            expectedVersion: row.version,
          })),
        },
      },
    );
    if (!result.ok) {
      toast.error(errorText(result.code));
      return;
    }
    toast.success(t("m03SchedulePublishedAll"));
    void load();
  }

  const stats = data.stats;
  const scheduled = stats.scheduled + stats.completed;
  const progress = stats.planned
    ? Math.min(100, Math.round((scheduled / stats.planned) * 100))
    : null;
  const statItems = [
    { label: t("m03ScheduleStatCompleted"), value: stats.completed },
    { label: t("m03ScheduleStatCancelled"), value: stats.cancelled },
    { label: t("m03ScheduleStatMakeup"), value: stats.makeup },
    { label: t("m03ScheduleStatDrafts"), value: stats.drafts },
  ];

  return (
    <div className="grid gap-4">
      <section
        className={cn(
          "grid overflow-hidden rounded-2xl border bg-card text-card-foreground shadow-xs",
          planned && "lg:grid-cols-2",
        )}
      >
        {planned ? (
          <div className="grid content-start gap-3 border-b p-5 lg:border-r lg:border-b-0">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-semibold">
                {t("m02ClassroomsPlannedSchedule")}
              </h2>
              {plannedAction}
            </div>
            <div className="text-sm">{planned}</div>
            <p className="text-xs text-muted-foreground">
              {t("m02ClassroomsPlannedScheduleHint")}
            </p>
          </div>
        ) : null}
        <div className="grid content-start gap-4 p-5">
          <div className="grid gap-2">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-sm text-muted-foreground">
                {t("m03ScheduleStatScheduled")}
              </span>
              <span className="text-2xl font-semibold tabular-nums">
                {scheduled}
                {stats.planned ? (
                  <span className="text-base font-normal text-muted-foreground">
                    /{stats.planned}
                  </span>
                ) : null}
              </span>
            </div>
            {progress !== null ? (
              <div
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={progress}
                aria-label={t("m03ScheduleStatScheduled")}
                className="h-2 overflow-hidden rounded-full bg-muted"
              >
                <div
                  className="h-full rounded-full bg-primary transition-[width]"
                  style={{ width: `${progress}%` }}
                />
              </div>
            ) : null}
          </div>
          <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {statItems.map((item) => (
              <div
                key={item.label}
                className="rounded-xl bg-muted/50 px-3 py-2"
              >
                <dt className="text-xs text-muted-foreground">{item.label}</dt>
                <dd className="text-lg font-semibold tabular-nums">
                  {item.value}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </section>
      {stats.overdue > 0 && editable ? (
        <p className="rounded-lg bg-amber-100 px-3 py-2 text-sm text-amber-900 dark:bg-amber-400/15 dark:text-amber-200">
          {t("m03ScheduleOverdue", { count: stats.overdue })}
        </p>
      ) : null}
      {onHoliday > 0 && editable ? (
        <p className="flex items-start gap-2 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800 dark:bg-rose-400/10 dark:text-rose-200">
          <CalendarOff aria-hidden className="mt-0.5 size-4 shrink-0" />
          {t("m03ScheduleHolidayLessons", { count: onHoliday })}
        </p>
      ) : null}

      <DataPanel
        title={t("m03ScheduleLessons")}
        description={t("m03ScheduleTimezoneNote", { timezone: data.timezone })}
        actions={
          editable ? (
            <div className="flex flex-wrap gap-2">
              {drafts.length > 0 && canPublish ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void publishAll()}
                >
                  <Send aria-hidden />
                  {t("m03SchedulePublishDrafts", { count: drafts.length })}
                </Button>
              ) : null}
              <Button
                variant="outline"
                size="sm"
                onClick={() => setLessonMode({ type: "create", kind: "EXTRA" })}
              >
                <CalendarPlus aria-hidden />
                {t("m03ScheduleAddLesson")}
              </Button>
              <Button size="sm" onClick={() => setRecurrenceOpen(true)}>
                <CalendarRange aria-hidden />
                {t("m03ScheduleCreateRecurrence")}
              </Button>
            </div>
          ) : null
        }
      >
        <div className="border-b px-4 py-2.5">
          <TimelineFilterBar
            value={filter}
            onChange={setFilter}
            counts={counts}
          />
        </div>
        <LessonTimeline
          key={filter}
          now={now}
          rows={visible.map((lesson) => {
            const holiday =
              lesson.status !== "CANCELLED"
                ? holidayOf.get(lesson.localOrigin.localDate)
                : undefined;
            return {
              id: lesson.id,
              code: lesson.code,
              title: lesson.title,
              startsAt: lesson.startsAt,
              endsAt: lesson.endsAt,
              timezone: lesson.timezone,
              mode: lesson.mode,
              place:
                lesson.mode === "ONLINE"
                  ? lesson.meetingUrl
                    ? t("m03ScheduleOnline")
                    : t("m03ScheduleNoLink")
                  : lesson.location || t("m03ScheduleInPerson"),
              status: lesson.status,
              kind: lesson.kind,
              note: lesson.cancelReason,
              badges: holiday ? <HolidayBadge name={holiday} /> : undefined,
              onOpen: () => setSelectedId(lesson.id),
              action: editable ? (
                <LessonMenu
                  lesson={lesson}
                  now={data.now}
                  canPublish={canPublish}
                  onAction={(action) => actions.run(action, lesson)}
                />
              ) : undefined,
            };
          })}
          empty={
            <MascotNotice
              variant="empty"
              density="compact"
              title={t("m03ScheduleEmpty")}
              description={
                editable ? t("m03ScheduleEmptyHint") : t("m03ScheduleEmptyRead")
              }
              action={
                editable && data.lessons.length === 0 ? (
                  <Button onClick={() => setRecurrenceOpen(true)}>
                    <CalendarRange aria-hidden />
                    {t("m03ScheduleCreateRecurrence")}
                  </Button>
                ) : undefined
              }
            />
          }
        />
      </DataPanel>

      <RecurrenceDialog
        classId={classId}
        open={recurrenceOpen}
        onOpenChange={setRecurrenceOpen}
        onCreated={() => void load()}
      />
      {lessonMode ? (
        <LessonDialog
          classId={classId}
          mode={lessonMode}
          open
          onOpenChange={(open) => !open && setLessonMode(null)}
          onSaved={() => void load()}
        />
      ) : null}
      {selected ? (
        <LessonDetailDialog
          lesson={selected}
          className={className}
          classCode={classCode}
          tone={0}
          showClassLink={false}
          editable={editable}
          canPublish={canPublish}
          canTakeAttendance={canTakeAttendance}
          now={now}
          onOpenChange={(open) => !open && setSelectedId(null)}
          onAction={(action) => {
            if (action !== "copyLink") setSelectedId(null);
            actions.run(action, selected);
          }}
        />
      ) : null}
      {actions.dialogs}
    </div>
  );
}

/** Menu thao tác của một buổi (sửa, hủy, bù, hoàn thành…). */
function LessonMenu({
  lesson,
  now,
  canPublish,
  onAction,
}: {
  lesson: TeacherLesson;
  now: string;
  canPublish: boolean;
  onAction: (action: LessonAction) => void;
}) {
  const t = useTranslations();
  const label = useLessonActionLabel();
  const items = lessonActions(lesson, { canPublish });
  if (!items.length) return <span aria-hidden className="size-8 shrink-0" />;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            className="shrink-0"
            aria-label={t("m03ScheduleActionsFor", { code: lesson.code })}
          />
        }
      >
        <MoreHorizontal aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        {items.map((action) => (
          <Fragment key={action}>
            {DESTRUCTIVE.has(action) ? <DropdownMenuSeparator /> : null}
            <DropdownMenuItem
              variant={DESTRUCTIVE.has(action) ? "destructive" : "default"}
              onClick={() => onAction(action)}
            >
              {label(action, lesson, new Date(now).getTime())}
            </DropdownMenuItem>
          </Fragment>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
