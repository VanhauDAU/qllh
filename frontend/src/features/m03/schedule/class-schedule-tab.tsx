"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import {
  CalendarPlus,
  CalendarRange,
  MapPin,
  MoreHorizontal,
  Send,
  Video,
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
import { DataPanel } from "@/features/portals/shared/data-panel";
import { MascotLoader, MascotNotice } from "@/features/mascot";
import type { ClassTabProps } from "../shared/coming";
import { LessonDialog, type LessonDialogMode } from "./lesson-dialog";
import { RecurrenceDialog } from "./recurrence-dialog";
import {
  LessonKindBadge,
  LessonStatusBadge,
  ReasonDialog,
  groupByDay,
  useLessonTime,
  type TeacherLesson,
} from "./schedule-parts";

type ClassLessons = {
  classStatus: string;
  timezone: string;
  now: string;
  lessons: TeacherLesson[];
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

type Filter = "upcoming" | "past" | "all";
type ReasonAction = "cancel" | "complete" | "reopen";

/**
 * Tab Lịch học của lớp (giáo viên): thống kê số buổi, danh sách theo ngày,
 * tạo lịch lặp/buổi lẻ, công bố, sửa, hủy/bù/khôi phục, hoàn thành/mở lại,
 * xóa nháp (mục 8.11, SCHEDULE-001–047).
 */
export function ClassScheduleTab({
  classId,
  readOnly,
  planned,
  plannedAction,
}: ClassTabProps & {
  /** Tóm tắt lịch dự kiến của lớp (M02), hiện cạnh thống kê. */
  planned?: React.ReactNode;
  plannedAction?: React.ReactNode;
}) {
  const t = useTranslations();
  const errorText = useErrorText();
  const time = useLessonTime();
  const [data, setData] = useState<ClassLessons | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("upcoming");
  const [recurrenceOpen, setRecurrenceOpen] = useState(false);
  const [lessonMode, setLessonMode] = useState<LessonDialogMode | null>(null);
  const [reasonFor, setReasonFor] = useState<{
    action: ReasonAction;
    lesson: TeacherLesson;
  } | null>(null);

  const load = useCallback(async () => {
    const result = await apiRequest<ClassLessons>(
      `/api/m03/classes/${classId}/lessons`,
    );
    if (result.ok) {
      setData(result.data);
      setError(null);
    } else setError(errorText(result.code));
  }, [classId, errorText]);

  useEffect(() => {
    void load();
  }, [load]);

  const visible = useMemo(() => {
    if (!data) return [];
    const now = new Date(data.now).getTime();
    if (filter === "all") return data.lessons;
    if (filter === "upcoming")
      return data.lessons.filter(
        (row) => new Date(row.endsAt).getTime() > now || row.status === "DRAFT",
      );
    return data.lessons
      .filter(
        (row) =>
          new Date(row.endsAt).getTime() <= now && row.status !== "DRAFT",
      )
      .reverse();
  }, [data, filter]);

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
  const drafts = data.lessons.filter((row) => row.status === "DRAFT");

  async function act(lesson: TeacherLesson, action: string, body: object = {}) {
    const result = await apiRequest(`/api/m03/lessons/${lesson.id}/${action}`, {
      body: { expectedVersion: lesson.version, ...body },
    });
    if (!result.ok) {
      toast.error(errorText(result.code));
      return;
    }
    toast.success(t("actionDone"));
    void load();
  }

  async function removeDraft(lesson: TeacherLesson) {
    const result = await apiRequest(`/api/m03/lessons/${lesson.id}`, {
      method: "DELETE",
      body: { expectedVersion: lesson.version },
    });
    if (!result.ok) {
      toast.error(errorText(result.code));
      return;
    }
    toast.success(t("m03ScheduleDraftDeleted"));
    void load();
  }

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
        <div
          role="tablist"
          aria-label={t("m03ScheduleFilter")}
          className="flex gap-1 border-b px-4 py-2"
        >
          {(["upcoming", "past", "all"] as const).map((value) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={filter === value}
              onClick={() => setFilter(value)}
              className={cn(
                "rounded-md px-3 py-1.5 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                filter === value
                  ? "bg-secondary font-medium text-secondary-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {t(
                value === "upcoming"
                  ? "m03ScheduleFilterUpcoming"
                  : value === "past"
                    ? "m03ScheduleFilterPast"
                    : "m03ScheduleFilterAll",
              )}
            </button>
          ))}
        </div>
        {visible.length === 0 ? (
          <div className="p-4">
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
          </div>
        ) : (
          <ol className="divide-y">
            {groupByDay(visible).map((group) => (
              <li key={group.key} className="grid gap-1 px-4 py-3">
                <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                  {time.day(group.first.startsAt, group.first.timezone)}
                </h3>
                <ul className="grid gap-1">
                  {group.items.map((lesson) => (
                    <LessonRow
                      key={lesson.id}
                      lesson={lesson}
                      now={data.now}
                      editable={editable}
                      canPublish={canPublish}
                      onEdit={() => setLessonMode({ type: "edit", lesson })}
                      onPublish={() => void act(lesson, "publish")}
                      onRestore={() => void act(lesson, "restore")}
                      onMakeup={() =>
                        setLessonMode({
                          type: "create",
                          kind: "MAKEUP",
                          makeupFor: lesson,
                        })
                      }
                      onReason={(action) => setReasonFor({ action, lesson })}
                      onDelete={() => void removeDraft(lesson)}
                    />
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        )}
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
      {reasonFor ? (
        <ReasonDialog
          open
          onOpenChange={(open) => !open && setReasonFor(null)}
          title={t(reasonTitle[reasonFor.action], {
            code: reasonFor.lesson.code,
          })}
          description={t(reasonHint[reasonFor.action])}
          submitLabel={t(reasonTitle[reasonFor.action], {
            code: reasonFor.lesson.code,
          })}
          destructive={reasonFor.action === "cancel"}
          reasonRequired={
            reasonFor.action !== "complete" ||
            new Date(reasonFor.lesson.endsAt).getTime() >
              new Date(data.now).getTime()
          }
          successText={t("actionDone")}
          onSubmit={(reason) =>
            apiRequest(
              `/api/m03/lessons/${reasonFor.lesson.id}/${reasonFor.action}`,
              {
                body: {
                  expectedVersion: reasonFor.lesson.version,
                  ...(reason ? { reason } : {}),
                },
              },
            )
          }
          onDone={() => void load()}
        />
      ) : null}
    </div>
  );
}

const reasonTitle = {
  cancel: "m03ScheduleCancelLesson",
  complete: "m03ScheduleCompleteLesson",
  reopen: "m03ScheduleReopenLesson",
} as const;
const reasonHint = {
  cancel: "m03ScheduleCancelHint",
  complete: "m03ScheduleCompleteHint",
  reopen: "m03ScheduleReopenHint",
} as const;

function LessonRow({
  lesson,
  now,
  editable,
  canPublish,
  onEdit,
  onPublish,
  onRestore,
  onMakeup,
  onReason,
  onDelete,
}: {
  lesson: TeacherLesson;
  now: string;
  editable: boolean;
  canPublish: boolean;
  onEdit: () => void;
  onPublish: () => void;
  onRestore: () => void;
  onMakeup: () => void;
  onReason: (action: ReasonAction) => void;
  onDelete: () => void;
}) {
  const t = useTranslations();
  const time = useLessonTime();
  const started =
    new Date(lesson.startsAt).getTime() <= new Date(now).getTime();
  const Icon = lesson.mode === "ONLINE" ? Video : MapPin;
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg py-1.5">
      <span className="w-24 text-sm font-medium tabular-nums">
        {time.time(lesson.startsAt, lesson.timezone)}–
        {time.time(lesson.endsAt, lesson.timezone)}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-xs text-muted-foreground">
            {lesson.code}
          </span>
          <span
            className={cn(
              "truncate text-sm",
              lesson.status === "CANCELLED" && "line-through",
            )}
          >
            {lesson.title || t("m03ScheduleUntitled")}
          </span>
          <LessonKindBadge kind={lesson.kind} />
        </span>
        <span className="flex items-center gap-1 text-xs text-muted-foreground">
          <Icon aria-hidden className="size-3" />
          {lesson.mode === "ONLINE"
            ? lesson.meetingUrl
              ? t("m03ScheduleOnline")
              : t("m03ScheduleNoLink")
            : lesson.location || t("m03ScheduleInPerson")}
          {lesson.cancelReason ? ` · ${lesson.cancelReason}` : null}
        </span>
      </span>
      <LessonStatusBadge status={lesson.status} />
      {editable ? (
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={t("m03ScheduleActionsFor", { code: lesson.code })}
              />
            }
          >
            <MoreHorizontal aria-hidden />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            {lesson.status === "DRAFT" && canPublish ? (
              <DropdownMenuItem onClick={onPublish}>
                {t("m03SchedulePublish")}
              </DropdownMenuItem>
            ) : null}
            {lesson.meetingUrl ? (
              <DropdownMenuItem
                onClick={() =>
                  void navigator.clipboard
                    .writeText(lesson.meetingUrl!)
                    .then(() => toast.success(t("m03ScheduleLinkCopied")))
                }
              >
                {t("m03ScheduleCopyLink")}
              </DropdownMenuItem>
            ) : null}
            {lesson.status !== "CANCELLED" ? (
              <DropdownMenuItem onClick={onEdit}>
                {t("m03ScheduleEdit")}
              </DropdownMenuItem>
            ) : null}
            {lesson.status === "SCHEDULED" ? (
              <DropdownMenuItem onClick={() => onReason("complete")}>
                {t(
                  started ? "m03ScheduleMarkDone" : "m03ScheduleMarkDoneEarly",
                )}
              </DropdownMenuItem>
            ) : null}
            {lesson.status === "COMPLETED" ? (
              <DropdownMenuItem onClick={() => onReason("reopen")}>
                {t("m03ScheduleReopen")}
              </DropdownMenuItem>
            ) : null}
            {lesson.status === "CANCELLED" ? (
              <>
                <DropdownMenuItem onClick={onMakeup}>
                  {t("m03ScheduleMakeup")}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={onRestore}>
                  {t("m03ScheduleRestore")}
                </DropdownMenuItem>
              </>
            ) : null}
            {lesson.status === "SCHEDULED" || lesson.status === "DRAFT" ? (
              <DropdownMenuSeparator />
            ) : null}
            {lesson.status === "SCHEDULED" ? (
              <DropdownMenuItem
                variant="destructive"
                onClick={() => onReason("cancel")}
              >
                {t("m03ScheduleCancel")}
              </DropdownMenuItem>
            ) : null}
            {lesson.status === "DRAFT" ? (
              <DropdownMenuItem variant="destructive" onClick={onDelete}>
                {t("m03ScheduleDeleteDraft")}
              </DropdownMenuItem>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </li>
  );
}
