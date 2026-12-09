"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import {
  CalendarOff,
  ChevronLeft,
  ChevronRight,
  MapPin,
  Trash2,
  Video,
} from "lucide-react";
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
import { cn } from "@qllh/ui/lib/utils";
import { apiRequest, useErrorText } from "@/lib/api-client";
import { PageHeader } from "@/features/portals/shared/page-header";
import { DataPanel } from "@/features/portals/shared/data-panel";
import { MascotLoader, MascotNotice } from "@/features/mascot";
import {
  LessonKindBadge,
  LessonStatusBadge,
  groupByDay,
  useLessonTime,
  type TeacherLesson,
} from "./schedule-parts";

type CalendarLesson = TeacherLesson & {
  classCode: string | null;
  className: string | null;
};
type TeacherCalendar = {
  now: string;
  overdue: number;
  classes: Array<{ id: string; code: string; name: string; status: string }>;
  lessons: CalendarLesson[];
};
type Holiday = {
  id: string;
  date: string;
  name: string;
  scope: "SYSTEM" | "WORKSPACE";
};

const DAY = 86_400_000;

/** Đầu tuần (thứ Hai, 00:00 giờ máy) chứa `date`. */
function mondayOf(date: Date) {
  const start = new Date(date);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  return start;
}

/**
 * Lịch dạy (SCHEDULE-053): mọi buổi của workspace theo tuần, lọc theo lớp,
 * nhắc buổi đã qua chưa đánh dấu hoàn thành; quản lý ngày nghỉ của workspace.
 * Thao tác trên từng buổi làm tại tab Lịch học của lớp.
 */
export function TeacherScheduleScreen() {
  const t = useTranslations();
  const errorText = useErrorText();
  const time = useLessonTime();
  const [weekStart, setWeekStart] = useState(() => mondayOf(new Date()));
  const [classId, setClassId] = useState("");
  const [data, setData] = useState<TeacherCalendar | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [holidaysOpen, setHolidaysOpen] = useState(false);

  const load = useCallback(async () => {
    const params = new URLSearchParams({
      from: weekStart.toISOString(),
      to: new Date(weekStart.getTime() + 7 * DAY).toISOString(),
    });
    if (classId) params.set("classId", classId);
    const result = await apiRequest<TeacherCalendar>(
      `/api/m03/lessons?${params}`,
    );
    if (result.ok) {
      setData(result.data);
      setError(null);
    } else setError(errorText(result.code));
  }, [weekStart, classId, errorText]);

  useEffect(() => {
    void load();
  }, [load]);

  const viewerTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const shift = (weeks: number) =>
    setWeekStart((current) => new Date(current.getTime() + weeks * 7 * DAY));
  const thisWeek = mondayOf(new Date()).getTime() === weekStart.getTime();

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
        <p className="mb-4 rounded-lg bg-amber-100 px-3 py-2 text-sm text-amber-900 dark:bg-amber-400/15 dark:text-amber-200">
          {t("m03ScheduleOverdue", { count: data.overdue })}
        </p>
      ) : null}
      <DataPanel
        title={t("m03ScheduleWeekOf", {
          from: time.day(weekStart.toISOString(), viewerTz),
          to: time.day(
            new Date(weekStart.getTime() + 6 * DAY).toISOString(),
            viewerTz,
          ),
        })}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <NativeSelect
              size="sm"
              aria-label={t("m03ScheduleFilterClass")}
              value={classId}
              onChange={(event) => setClassId(event.target.value)}
            >
              <NativeSelectOption value="">
                {t("m03ScheduleAllClasses")}
              </NativeSelectOption>
              {data?.classes.map((item) => (
                <NativeSelectOption key={item.id} value={item.id}>
                  {item.code} · {item.name}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            <Button
              variant="outline"
              size="icon-sm"
              aria-label={t("m03SchedulePrevWeek")}
              onClick={() => shift(-1)}
            >
              <ChevronLeft aria-hidden />
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={thisWeek}
              onClick={() => setWeekStart(mondayOf(new Date()))}
            >
              {t("m03ScheduleThisWeek")}
            </Button>
            <Button
              variant="outline"
              size="icon-sm"
              aria-label={t("m03ScheduleNextWeek")}
              onClick={() => shift(1)}
            >
              <ChevronRight aria-hidden />
            </Button>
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
        ) : data.lessons.length === 0 ? (
          <div className="p-4">
            <MascotNotice
              variant="empty"
              density="compact"
              title={t("m03ScheduleWeekEmpty")}
              description={t("m03ScheduleWeekEmptyHint")}
            />
          </div>
        ) : (
          <ol className="divide-y">
            {groupByDay(data.lessons).map((group) => (
              <li key={group.key} className="grid gap-2 px-4 py-3">
                <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                  {time.day(group.first.startsAt, group.first.timezone)}
                </h3>
                <ul className="grid gap-2">
                  {group.items.map((lesson) => {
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
                            <Link
                              href={`/giaovien/lop-hoc/${lesson.classId}?tab=lich-hoc`}
                              className="font-medium hover:underline"
                            >
                              {lesson.classCode} · {lesson.className}
                            </Link>
                            <span
                              className={cn(
                                "text-muted-foreground",
                                lesson.status === "CANCELLED" && "line-through",
                              )}
                            >
                              {lesson.code}
                              {lesson.title ? ` · ${lesson.title}` : ""}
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
                          </span>
                        </span>
                        <LessonStatusBadge status={lesson.status} />
                        {lesson.status === "SCHEDULED" && lesson.meetingUrl ? (
                          <a
                            href={lesson.meetingUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={buttonVariants({
                              variant: "outline",
                              size: "sm",
                            })}
                          >
                            {t("m03ScheduleOpenRoom")}
                          </a>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              </li>
            ))}
          </ol>
        )}
      </DataPanel>
      <HolidaysDialog open={holidaysOpen} onOpenChange={setHolidaysOpen} />
    </>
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
