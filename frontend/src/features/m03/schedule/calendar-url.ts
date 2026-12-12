import type { CalendarSelection } from "./schedule-week";

export const SCHEDULE_STATUSES = [
  "SCHEDULED",
  "COMPLETED",
  "DRAFT",
  "CANCELLED",
] as const;
type ScheduleStatus = (typeof SCHEDULE_STATUSES)[number];

export type ScheduleFilters = {
  courseId: string;
  classId: string;
  status: ScheduleStatus | "";
};

export const noScheduleFilters: ScheduleFilters = {
  courseId: "",
  classId: "",
  status: "",
};

export function calendarDate(key: string | null): Date | null {
  if (!key || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return null;
  const date = new Date(`${key}T00:00:00`);
  const [year, month, day] = key.split("-").map(Number);
  if (
    year! < 1000 ||
    date.getFullYear() !== year ||
    date.getMonth() + 1 !== month ||
    date.getDate() !== day
  )
    return null;
  return date;
}

export function readScheduleUrl(params: Pick<URLSearchParams, "get">) {
  const date = params.get("date");
  const day = params.get("day");
  const id = (value: string | null) =>
    value && /^[\w-]{1,40}$/.test(value) ? value : "";
  const calendar: CalendarSelection = {
    view: params.get("view") === "month" ? "month" : "week",
    anchor: calendarDate(date) ? date : null,
    selected: calendarDate(day) ? day : null,
  };
  const filters: ScheduleFilters = {
    courseId: id(params.get("course")),
    classId: id(params.get("class")),
    status:
      SCHEDULE_STATUSES.find((status) => status === params.get("status")) ?? "",
  };
  return { calendar, filters };
}

export function validScheduleFilters(
  filters: ScheduleFilters,
  classes: readonly { id: string; course: { id: string } }[],
): ScheduleFilters {
  const courseId = classes.some((item) => item.course.id === filters.courseId)
    ? filters.courseId
    : "";
  const classId = classes.some(
    (item) =>
      item.id === filters.classId && (!courseId || item.course.id === courseId),
  )
    ? filters.classId
    : "";
  return { ...filters, courseId, classId };
}

export function writeScheduleUrl(
  params: URLSearchParams,
  calendar: CalendarSelection,
  filters: ScheduleFilters,
) {
  const next = new URLSearchParams(params);
  for (const [key, value] of Object.entries({
    view: calendar.view === "month" ? "month" : null,
    date: calendar.anchor,
    day: calendar.selected,
    course: filters.courseId,
    class: filters.classId,
    status: filters.status,
  })) {
    if (value) next.set(key, value);
    else next.delete(key);
  }
  return next;
}
