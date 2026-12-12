"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { AlertTriangle, CalendarOff, X } from "lucide-react";
import { Button } from "@qllh/ui/components/button";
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
import { useErrorText } from "@/lib/api-client";
import { useLiveRefresh } from "@/features/realtime/use-live-refresh";
import { useApiQuery } from "@/lib/api-query";
import { PageHeader } from "@/features/portals/shared/page-header";
import { DataPanel } from "@/features/portals/shared/data-panel";
import { MascotLoader, MascotNotice } from "@/features/mascot";
import { HolidaysEditor, holidayLookup, type Holiday } from "./holidays-editor";
import {
  LESSON_KIND_LABEL,
  LESSON_STATUS_LABEL,
  useLessonTime,
  type TeacherLesson,
} from "./schedule-parts";
import {
  CalendarToolbar,
  ScheduleCalendar,
  useCalendar,
  type CalendarItem,
} from "./schedule-week";
import { lessonHref } from "@/features/teaching/links";
import { useQueryNavigate } from "@/features/portals/shared/query-link";
import {
  noScheduleFilters,
  readScheduleUrl,
  SCHEDULE_STATUSES,
  validScheduleFilters,
  writeScheduleUrl,
  type ScheduleFilters,
} from "./calendar-url";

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

/**
 * Lịch dạy (SCHEDULE-053): lịch Tuần/Tháng mọi lớp của workspace,
 * lọc Khóa học → Lớp → Trạng thái (lọc ngay trên trình duyệt, kèm số buổi),
 * nhắc buổi đã qua chưa hoàn thành; ngày nghỉ đánh dấu trên lịch và trên
 * buổi trùng ngày nghỉ (chỉ cảnh báo — Q08); quản lý ngày nghỉ của workspace.
 * Mở thẳng trang giảng dạy của buổi và lưu lịch đang xem trong URL.
 */
export function TeacherScheduleScreen() {
  const t = useTranslations();
  const errorText = useErrorText();
  const time = useLessonTime();
  const params = useSearchParams();
  const navigate = useQueryNavigate();
  const url = readScheduleUrl(params);
  const week = useCalendar({
    initial: url.calendar,
    onChange: (calendar) => {
      const next = writeScheduleUrl(
        new URLSearchParams(params),
        calendar,
        url.filters,
      );
      navigate(next.size ? `?${next}` : "?", { replace: true });
    },
  });
  const { ready, today } = week;
  useEffect(() => {
    if (!ready || readScheduleUrl(params).calendar.anchor) return;
    const next = new URLSearchParams(params);
    next.set("date", today);
    navigate(`?${next}`, { replace: true });
  }, [params, ready, today, navigate]);
  const ids = { course: useId(), klass: useId(), status: useId() };
  const [holidaysOpen, setHolidaysOpen] = useState(false);

  // Cache theo khoảng đang xem: quay lại tuần/tháng đã xem hiện ngay; chuyển
  // khoảng giữ lịch cũ trong lúc tải khoảng mới thay vì nháy về khung chờ.
  const calendar = useApiQuery<TeacherCalendar>(
    `/api/m03/lessons?${new URLSearchParams({
      from: week.range.from.toISOString(),
      to: week.range.to.toISOString(),
    })}`,
    { keepPrevious: true },
  );
  // Realtime (ADR 0012): tự tải lại khi có thông báo liên quan.
  useLiveRefresh(["schedule"], () => calendar.refetch());
  const data = calendar.data ?? null;
  const error = !data && calendar.error ? errorText(calendar.error.code) : null;
  const load = () => calendar.refetch();

  const classes = useMemo(() => data?.classes ?? [], [data]);
  const filters = validScheduleFilters(url.filters, classes);
  const { courseId, classId, status } = filters;
  const changeFilters = (nextFilters: ScheduleFilters) => {
    const next = writeScheduleUrl(
      new URLSearchParams(params),
      url.calendar,
      nextFilters,
    );
    navigate(next.size ? `?${next}` : "?", { replace: true });
  };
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
  // Tổng kết chỉ tính ngày thuộc tuần/tháng đang xem (lưới tháng còn hiện
  // vài ngày của tháng liền kề).
  const periodKeys = new Set(
    week.days.filter((day) => day.inPeriod).map((day) => day.key),
  );
  const inPeriod = visible.filter((row) =>
    periodKeys.has(row.localOrigin.localDate),
  );
  const minutes = inPeriod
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
      showPlace: row.mode === "IN_PERSON" || !row.meetingUrl,
      cancelled: row.status === "CANCELLED",
      makeup: row.kind === "MAKEUP",
      draft: row.status === "DRAFT",
      href: lessonHref(row.id),
      tags: [
        row.status !== "SCHEDULED" ? t(LESSON_STATUS_LABEL[row.status]) : "",
        row.kind !== "REGULAR" ? t(LESSON_KIND_LABEL[row.kind]) : "",
      ].filter(Boolean),
      warnings: holiday
        ? [
            {
              text: t("m03ScheduleOnHoliday"),
              title: t("m03ScheduleOnHolidayTitle", { name: holiday }),
            },
          ]
        : undefined,
    };
  };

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
      {data && data.overdue > 0 ? (
        <p className="mb-4 flex items-start gap-2 rounded-xl bg-amber-100 px-4 py-3 text-sm text-amber-900 dark:bg-amber-400/15 dark:text-amber-200">
          <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" />
          {t("m03ScheduleOverdue", { count: data.overdue })}
        </p>
      ) : null}
      <DataPanel>
        <CalendarToolbar calendar={week}>
          <FilterSelect
            id={ids.course}
            label={t("m03ScheduleCourse")}
            value={courseId}
            onChange={(value) => {
              changeFilters(
                validScheduleFilters({ ...filters, courseId: value }, classes),
              );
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
            onChange={(value) => changeFilters({ ...filters, classId: value })}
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
            onChange={(value) =>
              changeFilters({
                ...filters,
                status: SCHEDULE_STATUSES.find((item) => item === value) ?? "",
              })
            }
            options={[
              { value: "", label: t("m03ScheduleAllStatuses") },
              ...SCHEDULE_STATUSES.map((value) => ({
                value,
                label: `${t(LESSON_STATUS_LABEL[value])} (${count((row) => row.status === value)})`,
              })),
            ]}
          />
          {filtered ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => changeFilters(noScheduleFilters)}
            >
              <X aria-hidden />
              {t("m03ScheduleClearFilters")}
            </Button>
          ) : null}
        </CalendarToolbar>
        {data && !error ? (
          <p className="border-b px-4 py-2 text-sm text-muted-foreground">
            {t(
              week.view === "month"
                ? "m03ScheduleMonthSummary"
                : "m03ScheduleWeekSummary",
              {
                count: inPeriod.length,
                hours: Math.round((minutes / 60) * 10) / 10,
              },
            )}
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
          <ScheduleCalendar
            calendar={week}
            items={visible.map(toItem)}
            holidays={holidays}
            empty={
              <MascotNotice
                variant={filtered ? "thinking" : "empty"}
                density="compact"
                title={
                  filtered
                    ? t("m03ScheduleNoMatch")
                    : week.view === "month"
                      ? t("m03ScheduleMonthEmpty")
                      : t("m03ScheduleWeekEmpty")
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
    </>
  );
}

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
