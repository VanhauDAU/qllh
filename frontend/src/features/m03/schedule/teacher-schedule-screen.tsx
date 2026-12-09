"use client";

import { useCallback, useEffect, useId, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { AlertTriangle, CalendarOff, Trash2, Video, X } from "lucide-react";
import { Button, buttonVariants } from "@qllh/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@qllh/ui/components/dialog";
import { Input } from "@qllh/ui/components/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@qllh/ui/components/native-select";
import { toast } from "@qllh/ui/components/sonner";
import { apiRequest, useErrorText } from "@/lib/api-client";
import { PageHeader } from "@/features/portals/shared/page-header";
import { DataPanel } from "@/features/portals/shared/data-panel";
import { MascotLoader, MascotNotice } from "@/features/mascot";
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
};
type Holiday = {
  id: string;
  date: string;
  name: string;
  scope: "SYSTEM" | "WORKSPACE";
};

const DAY = 86_400_000;
const STATUSES = ["SCHEDULED", "COMPLETED", "DRAFT", "CANCELLED"] as const;

/**
 * Lịch dạy (SCHEDULE-053): lịch tuần mọi lớp của workspace, buổi tiếp theo,
 * lọc Khóa học → Lớp → Trạng thái (lọc ngay trên trình duyệt, kèm số buổi),
 * nhắc buổi đã qua chưa hoàn thành; quản lý ngày nghỉ của workspace.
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

  const toItem = (row: CalendarLesson): CalendarItem => ({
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
      row.status !== "SCHEDULED" || row.kind !== "REGULAR" ? (
        <>
          {row.status !== "SCHEDULED" ? (
            <LessonStatusBadge status={row.status} />
          ) : null}
          <LessonKindBadge kind={row.kind} />
        </>
      ) : undefined,
  });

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
      <HolidaysDialog open={holidaysOpen} onOpenChange={setHolidaysOpen} />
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
    <div className="grid gap-1">
      <label htmlFor={id} className="text-xs font-medium text-muted-foreground">
        {label}
      </label>
      <NativeSelect
        id={id}
        size="sm"
        className="w-full min-w-40 sm:w-auto"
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
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations();
  const errorText = useErrorText();
  const time = useLessonTime();
  const [year, setYear] = useState(() => new Date().getFullYear());
  const [rows, setRows] = useState<Holiday[] | null>(null);
  const [date, setDate] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const result = await apiRequest<Holiday[]>(
      `/api/m03/holidays?year=${year}`,
    );
    if (result.ok) setRows(result.data);
    else toast.error(errorText(result.code));
  }, [year, errorText]);

  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  async function add(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    const result = await apiRequest("/api/m03/holidays", {
      body: { date, name: name.trim() },
    });
    setBusy(false);
    if (!result.ok) {
      toast.error(errorText(result.code));
      return;
    }
    setDate("");
    setName("");
    toast.success(t("m03ScheduleHolidayAdded"));
    void load();
  }

  async function remove(holiday: Holiday) {
    const result = await apiRequest(`/api/m03/holidays/${holiday.id}`, {
      method: "DELETE",
      body: {},
    });
    if (!result.ok) {
      toast.error(errorText(result.code));
      return;
    }
    void load();
  }

  const years = useMemo(() => {
    const now = new Date().getFullYear();
    return [now - 1, now, now + 1, now + 2];
  }, []);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent closeLabel={t("modalClose")} className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("m03ScheduleHolidays")}</DialogTitle>
          <DialogDescription>{t("m03ScheduleHolidaysHint")}</DialogDescription>
        </DialogHeader>
        <NativeSelect
          size="sm"
          aria-label={t("m03ScheduleYear")}
          value={String(year)}
          onChange={(event) => setYear(Number(event.target.value))}
        >
          {years.map((value) => (
            <NativeSelectOption key={value} value={String(value)}>
              {value}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <ul className="max-h-64 divide-y overflow-y-auto rounded-lg border">
          {rows === null ? (
            <li className="p-3 text-sm text-muted-foreground">
              {t("loading")}
            </li>
          ) : rows.length === 0 ? (
            <li className="p-3 text-sm text-muted-foreground">
              {t("m03ScheduleHolidaysEmpty")}
            </li>
          ) : (
            rows.map((holiday) => (
              <li
                key={holiday.id}
                className="flex items-center gap-3 px-3 py-2 text-sm"
              >
                <span className="w-32 tabular-nums">
                  {time.localDay(holiday.date)}
                </span>
                <span className="min-w-0 flex-1 truncate">{holiday.name}</span>
                {holiday.scope === "SYSTEM" ? (
                  <span className="text-xs text-muted-foreground">
                    {t("m03ScheduleHolidaySystem")}
                  </span>
                ) : (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={t("m03ScheduleHolidayDelete", {
                      name: holiday.name,
                    })}
                    onClick={() => void remove(holiday)}
                  >
                    <Trash2 aria-hidden />
                  </Button>
                )}
              </li>
            ))
          )}
        </ul>
        <form onSubmit={add} className="flex flex-wrap gap-2">
          <Input
            type="date"
            required
            aria-label={t("m03ScheduleDate")}
            className="w-40"
            value={date}
            onChange={(event) => setDate(event.target.value)}
          />
          <Input
            required
            maxLength={120}
            aria-label={t("m03ScheduleHolidayName")}
            placeholder={t("m03ScheduleHolidayName")}
            className="min-w-0 flex-1"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <Button type="submit" disabled={busy || !date || !name.trim()}>
            {t("m03ScheduleHolidayAdd")}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
