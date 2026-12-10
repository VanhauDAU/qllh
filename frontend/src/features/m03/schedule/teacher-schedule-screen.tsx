"use client";

import { useCallback, useEffect, useId, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { AlertTriangle, CalendarOff, Video, X } from "lucide-react";
import { Button, buttonVariants } from "@qllh/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@qllh/ui/components/dialog";
import {
  NativeSelect,
  NativeSelectOption,
} from "@qllh/ui/components/native-select";
import { apiRequest, useErrorText } from "@/lib/api-client";
import { PageHeader } from "@/features/portals/shared/page-header";
import { DataPanel } from "@/features/portals/shared/data-panel";
import { MascotLoader, MascotNotice } from "@/features/mascot";
import { HolidayBadge } from "./schedule-parts";
import { HolidaysEditor, holidayLookup, type Holiday } from "./holidays-editor";
import {
  LessonKindBadge,
  LessonStatusBadge,
  useLessonTime,
  type TeacherLesson,
} from "./schedule-parts";
import {
  NextLessonCard,
  WeekCalendar,
  WeekToolbar,
  useWeek,
  type CalendarItem,
} from "./schedule-week";
import { useLessonActions } from "./lesson-actions";
import { LessonDetailDialog } from "./lesson-detail-dialog";

type CalendarLesson = TeacherLesson & {
  classCode: string | null;
  className: string | null;
};
type CalendarClass = {
  id: string;
  code: string;
  name: string;
  status: string;
  timezone: string;
  course: { id: string; name: string };
};
type TeacherCalendar = {
  now: string;
  overdue: number;
  classes: CalendarClass[];
  lessons: CalendarLesson[];
  holidays: Holiday[];
};

const DAY = 86_400_000;
const STATUSES = ["SCHEDULED", "COMPLETED", "DRAFT", "CANCELLED"] as const;

/**
 * Lịch dạy (SCHEDULE-053): lịch tuần mọi lớp của workspace, buổi tiếp theo,
 * lọc Khóa học → Lớp → Trạng thái (lọc ngay trên trình duyệt, kèm số buổi),
 * nhắc buổi đã qua chưa hoàn thành; ngày nghỉ đánh dấu trên lịch và trên
 * buổi trùng ngày nghỉ (chỉ cảnh báo — Q08); quản lý ngày nghỉ của workspace.
 * Thao tác trên từng buổi làm tại tab Lịch học của lớp.
 */
export function TeacherScheduleScreen() {
  const t = useTranslations();
  const errorText = useErrorText();
  const time = useLessonTime();
  const week = useWeek();
  const ids = { course: useId(), klass: useId(), status: useId() };
  const [courseId, setCourseId] = useState("");
  const [classId, setClassId] = useState("");
  const [status, setStatus] = useState("");
  const [data, setData] = useState<TeacherCalendar | null>(null);
  const [next, setNext] = useState<CalendarLesson | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [holidaysOpen, setHolidaysOpen] = useState(false);
  const [selected, setSelected] = useState<CalendarLesson | null>(null);

  const load = useCallback(async () => {
    const params = new URLSearchParams({
      from: week.range.from.toISOString(),
      to: week.range.to.toISOString(),
    });
    const result = await apiRequest<TeacherCalendar>(
      `/api/m03/lessons?${params}`,
    );
    if (result.ok) {
      setData(result.data);
      setError(null);
    } else setError(errorText(result.code));
  }, [week.range, errorText]);

  useEffect(() => {
    void load();
  }, [load]);

  // Buổi tiếp theo (có thể ngoài tuần đang xem): tìm trong 30 ngày tới.
  const loadNext = useCallback(() => {
    const from = new Date(Date.now() - 6 * 3_600_000);
    void apiRequest<TeacherCalendar>(
      `/api/m03/lessons?${new URLSearchParams({
        from: from.toISOString(),
        to: new Date(from.getTime() + 30 * DAY).toISOString(),
        status: "SCHEDULED",
      })}`,
    ).then((result) => {
      if (!result.ok) return;
      const now = Date.now();
      setNext(
        result.data.lessons.find(
          (row) => new Date(row.endsAt).getTime() > now,
        ) ?? null,
      );
    });
  }, []);
  useEffect(() => loadNext(), [loadNext]);

  const actions = useLessonActions({
    now: Date.now(),
    onChanged: () => {
      void load();
      loadNext();
    },
  });

  const classes = useMemo(() => data?.classes ?? [], [data]);
  const tone = useMemo(
    () => new Map(classes.map((item, index) => [item.id, index])),
    [classes],
  );
  const courseOf = useMemo(
    () => new Map(classes.map((item) => [item.id, item.course.id])),
    [classes],
  );
  const lessons = data?.lessons ?? [];
  const holidays = useMemo(() => data?.holidays ?? [], [data]);
  const holidayOf = useMemo(() => holidayLookup(holidays), [holidays]);
  const count = (pred: (row: CalendarLesson) => boolean) =>
    lessons.filter(pred).length;
  const courses = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of classes) map.set(item.course.id, item.course.name);
    return [...map].map(([id, name]) => ({ id, name }));
  }, [classes]);
  const classOptions = classes.filter(
    (item) => !courseId || item.course.id === courseId,
  );
  const visible = lessons.filter(
    (row) =>
      (!courseId || courseOf.get(row.classId) === courseId) &&
      (!classId || row.classId === classId) &&
      (!status || row.status === status),
  );
  const filtered = Boolean(courseId || classId || status);
  const minutes = visible
    .filter((row) => row.status !== "CANCELLED")
    .reduce(
      (sum, row) =>
        sum +
        (new Date(row.endsAt).getTime() - new Date(row.startsAt).getTime()) /
          60_000,
      0,
    );

  const toItem = (row: CalendarLesson): CalendarItem => {
    const holiday =
      row.status !== "CANCELLED"
        ? holidayOf.get(row.localOrigin.localDate)
        : undefined;
    return {
      id: row.id,
      dateKey: row.localOrigin.localDate,
      startsAt: row.startsAt,
      endsAt: row.endsAt,
      timeLabel: `${time.time(row.startsAt, row.timezone)}–${time.time(row.endsAt, row.timezone)}`,
      title: row.className ?? row.code,
      subtitle: [row.classCode, row.title || row.code]
        .filter(Boolean)
        .join(" · "),
      mode: row.mode,
      place:
        row.mode === "ONLINE"
          ? row.meetingUrl
            ? t("m03ScheduleOnline")
            : t("m03ScheduleNoLink")
          : row.location || t("m03ScheduleInPerson"),
      tone: tone.get(row.classId) ?? 0,
      cancelled: row.status === "CANCELLED",
      draft: row.status === "DRAFT",
      onSelect: () => setSelected(row),
      badge:
        row.status !== "SCHEDULED" || row.kind !== "REGULAR" || holiday ? (
          <>
            {holiday ? <HolidayBadge name={holiday} /> : null}
            {row.status !== "SCHEDULED" ? (
              <LessonStatusBadge status={row.status} />
            ) : null}
            {row.kind !== "REGULAR" ? (
              <LessonKindBadge kind={row.kind} />
            ) : null}
          </>
        ) : undefined,
    };
  };

  const nextItem = next ? toItem(next) : null;
  // Lấy bản mới nhất của buổi đang mở sau mỗi lần tải lại.
  const current = selected
    ? (lessons.find((row) => row.id === selected.id) ?? selected)
    : null;
  const currentClass = current
    ? classes.find((item) => item.id === current.classId)
    : undefined;
  const roomOpen =
    next?.meetingUrl &&
    Date.now() >= new Date(next.startsAt).getTime() - 30 * 60_000;

  return (
    <>
      <PageHeader
        title={t("navSchedule")}
        description={t("m03ScheduleTeacherHint")}
        actions={
          <Button variant="outline" onClick={() => setHolidaysOpen(true)}>
            <CalendarOff aria-hidden />
            {t("m03ScheduleHolidays")}
          </Button>
        }
      />
      <NextLessonCard
        item={nextItem}
        action={
          next ? (
            roomOpen ? (
              <a
                href={next.meetingUrl!}
                target="_blank"
                rel="noopener noreferrer"
                className={buttonVariants()}
              >
                <Video aria-hidden />
                {t("m03ScheduleOpenRoom")}
              </a>
            ) : (
              <Button variant="outline" onClick={() => setSelected(next)}>
                {t("m03ScheduleLessonDetail")}
              </Button>
            )
          ) : null
        }
      />
      {data && data.overdue > 0 ? (
        <p className="mb-4 flex items-start gap-2 rounded-xl bg-amber-100 px-4 py-3 text-sm text-amber-900 dark:bg-amber-400/15 dark:text-amber-200">
          <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" />
          {t("m03ScheduleOverdue", { count: data.overdue })}
        </p>
      ) : null}
      <DataPanel>
        <WeekToolbar week={week}>
          <FilterSelect
            id={ids.course}
            label={t("m03ScheduleCourse")}
            value={courseId}
            onChange={(value) => {
              setCourseId(value);
              if (classId && value && courseOf.get(classId) !== value)
                setClassId("");
            }}
            options={[
              { value: "", label: t("m03ScheduleAllCourses") },
              ...courses.map((course) => ({
                value: course.id,
                label: `${course.name} (${count((row) => courseOf.get(row.classId) === course.id)})`,
              })),
            ]}
          />
          <FilterSelect
            id={ids.klass}
            label={t("m03ScheduleClass")}
            value={classId}
            onChange={setClassId}
            options={[
              { value: "", label: t("m03ScheduleAllClasses") },
              ...classOptions.map((item) => ({
                value: item.id,
                label: `${item.code} · ${item.name} (${count((row) => row.classId === item.id)})`,
              })),
            ]}
          />
          <FilterSelect
            id={ids.status}
            label={t("m03ScheduleStatus")}
            value={status}
            onChange={setStatus}
            options={[
              { value: "", label: t("m03ScheduleAllStatuses") },
              ...STATUSES.map((value) => ({
                value,
                label: `${t(statusKey[value])} (${count((row) => row.status === value)})`,
              })),
            ]}
          />
          {filtered ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setCourseId("");
                setClassId("");
                setStatus("");
              }}
            >
              <X aria-hidden />
              {t("m03ScheduleClearFilters")}
            </Button>
          ) : null}
        </WeekToolbar>
        {data && !error ? (
          <p className="border-b px-4 py-2 text-sm text-muted-foreground">
            {t("m03ScheduleWeekSummary", {
              count: visible.length,
              hours: Math.round((minutes / 60) * 10) / 10,
            })}
          </p>
        ) : null}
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
            items={visible.map(toItem)}
            holidays={holidays}
            empty={
              <MascotNotice
                variant={filtered ? "thinking" : "empty"}
                density="compact"
                title={
                  filtered ? t("m03ScheduleNoMatch") : t("m03ScheduleWeekEmpty")
                }
                description={
                  filtered
                    ? t("m03ScheduleNoMatchHint")
                    : t("m03ScheduleWeekEmptyHint")
                }
              />
            }
          />
        )}
      </DataPanel>
      <HolidaysDialog
        open={holidaysOpen}
        onOpenChange={setHolidaysOpen}
        onChanged={() => void load()}
      />
      {current ? (
        <LessonDetailDialog
          lesson={current}
          className={current.className ?? ""}
          classCode={current.classCode ?? ""}
          tone={tone.get(current.classId) ?? 0}
          editable={
            currentClass?.status === "ACTIVE" ||
            currentClass?.status === "DRAFT"
          }
          canPublish={currentClass?.status === "ACTIVE"}
          canTakeAttendance={
            currentClass?.status === "ACTIVE" ||
            currentClass?.status === "COMPLETED"
          }
          now={Date.now()}
          onOpenChange={(open) => !open && setSelected(null)}
          onAction={(action) => {
            if (action !== "copyLink") setSelected(null);
            actions.run(action, current);
          }}
        />
      ) : null}
      {actions.dialogs}
    </>
  );
}

const statusKey = {
  DRAFT: "m03LessonDraft",
  SCHEDULED: "m03LessonScheduled",
  COMPLETED: "m03LessonCompleted",
  CANCELLED: "m03LessonCancelled",
} as const;

export function FilterSelect({
  id,
  label,
  value,
  onChange,
  options,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <div className="grid min-w-0 gap-1">
      <label htmlFor={id} className="text-xs font-medium text-muted-foreground">
        {label}
      </label>
      <NativeSelect
        id={id}
        size="sm"
        className="w-full sm:w-auto sm:min-w-40"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {options.map((option) => (
          <NativeSelectOption key={option.value} value={option.value}>
            {option.label}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </div>
  );
}

/** Ngày nghỉ (Q08): hệ thống (chỉ xem) + workspace (thêm/xóa). */
function HolidaysDialog({
  open,
  onOpenChange,
  onChanged,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChanged: () => void;
}) {
  const t = useTranslations();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent closeLabel={t("modalClose")} className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("m03ScheduleHolidays")}</DialogTitle>
          <DialogDescription>{t("m03ScheduleHolidaysHint")}</DialogDescription>
        </DialogHeader>
        {open ? (
          <HolidaysEditor endpoint="/api/m03/holidays" onChanged={onChanged} />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
