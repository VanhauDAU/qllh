"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import {
  ClipboardCheck,
  MessageSquareWarning,
  Search,
  UserRoundX,
  type LucideIcon,
} from "lucide-react";
import { Button, buttonVariants } from "@qllh/ui/components/button";
import { Input } from "@qllh/ui/components/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@qllh/ui/components/native-select";
import { cn } from "@qllh/ui/lib/utils";
import { useErrorText } from "@/lib/api-client";
import { useLiveRefresh } from "@/features/realtime/use-live-refresh";
import { useApiQuery } from "@/lib/api-query";
import { PageHeader } from "@/features/portals/shared/page-header";
import { EmptyState } from "@/features/portals/shared/data-panel";
import { MascotLoader, MascotNotice } from "@/features/mascot";
import { AbsenceReviewList, DisputeReviewList } from "./teacher-absences";

type Lesson = {
  id: string;
  code: string;
  startsAt: string;
  endsAt: string;
  timezone: string;
  attendanceVersion: number;
  classId: string;
  classroom: {
    name: string;
    code: string;
    courseId: string;
    course: { name: string };
  };
  summary: { present: number; total: number } | null;
};
type Tasks = {
  now: string;
  lessons: Lesson[];
  pendingLessons: number;
  pendingAbsences: number;
  openDisputes: number;
};
type Tab = "buoi-hoc" | "bao-vang" | "doi-soat";
type Show = "all" | "pending" | "done";
const TABS: Tab[] = ["buoi-hoc", "bao-vang", "doi-soat"];

/** Khóa ngày yyyy-mm-dd theo múi giờ của buổi để nhóm danh sách. */
const dayKey = (iso: string, timeZone: string) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(iso));

export function TeacherAttendanceScreen() {
  const t = useTranslations();
  const errorText = useErrorText();
  const [tab, setTab] = useState<Tab>("buoi-hoc");
  // Cache: quay lại trang hiện danh sách việc ngay rồi làm mới ngầm.
  const tasks = useApiQuery<Tasks>("/api/m03/attendance/tasks");
  // Realtime (ADR 0012): tự tải lại khi có thông báo liên quan.
  useLiveRefresh(["attendance", "absences", "schedule"], () => tasks.refetch());
  const data = tasks.data ?? null;
  const error = !data && tasks.error ? errorText(tasks.error.code) : null;
  const load = () => tasks.refetch();
  useEffect(() => {
    const value = new URLSearchParams(window.location.search).get("tab");
    if (TABS.includes(value as Tab)) setTab(value as Tab);
  }, []);
  function pick(next: Tab) {
    setTab(next);
    const url = new URL(window.location.href);
    if (next === TABS[0]) url.searchParams.delete("tab");
    else url.searchParams.set("tab", next);
    window.history.replaceState(null, "", url);
  }
  const tabs: { id: Tab; label: string; icon: LucideIcon; count: number }[] = [
    {
      id: "buoi-hoc",
      label: t("m03AttendanceTabLessons"),
      icon: ClipboardCheck,
      count: data?.pendingLessons ?? 0,
    },
    {
      id: "bao-vang",
      label: t("m03AttendanceTabAbsences"),
      icon: UserRoundX,
      count: data?.pendingAbsences ?? 0,
    },
    {
      id: "doi-soat",
      label: t("m03AttendanceTabDisputes"),
      icon: MessageSquareWarning,
      count: data?.openDisputes ?? 0,
    },
  ];
  return (
    <div className="space-y-4">
      <PageHeader
        title={t("m03AttendanceTitle")}
        description={t("m03AttendanceRecentHint")}
      />
      {error ? (
        <MascotNotice
          variant="error"
          title={t("m03AttendanceError")}
          description={error}
          action={
            <Button onClick={() => void load()}>
              {t("m03AttendanceRetry")}
            </Button>
          }
        />
      ) : !data ? (
        <MascotLoader active layout="page" />
      ) : (
        <>
          <div
            role="tablist"
            aria-label={t("m03AttendanceTitle")}
            className="flex gap-1 overflow-x-auto rounded-2xl border bg-card p-1.5 shadow-xs"
          >
            {tabs.map((item) => {
              const current = item.id === tab;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={current}
                  onClick={() => pick(item.id)}
                  className={cn(
                    "inline-flex min-h-9 shrink-0 items-center gap-2 rounded-xl px-3.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                    current
                      ? "bg-primary text-primary-foreground shadow-xs"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  <item.icon aria-hidden className="size-4" />
                  {item.label}
                  {item.count > 0 && (
                    <span
                      className={cn(
                        "min-w-5 rounded-full px-1.5 text-center text-xs tabular-nums",
                        current
                          ? "bg-primary-foreground/20"
                          : "bg-amber-500/15 text-amber-700 dark:text-amber-300",
                      )}
                    >
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <section
            role="tabpanel"
            className="overflow-hidden rounded-2xl border bg-card shadow-xs"
          >
            {tab === "buoi-hoc" && <LessonList data={data} />}
            {tab === "bao-vang" && (
              <AbsenceReviewList onChanged={() => void load()} />
            )}
            {tab === "doi-soat" && (
              <DisputeReviewList onChanged={() => void load()} />
            )}
          </section>
        </>
      )}
    </div>
  );
}

function LessonList({ data }: { data: Tasks }) {
  const t = useTranslations();
  const format = useFormatter();
  const [show, setShow] = useState<Show>("all");
  const [query, setQuery] = useState("");
  const [courseId, setCourseId] = useState("");
  const [classId, setClassId] = useState("");
  const now = new Date(data.now).getTime();
  const courses = useMemo(
    () => [
      ...new Map(
        data.lessons.map((l) => [
          l.classroom.courseId,
          { id: l.classroom.courseId, name: l.classroom.course.name },
        ]),
      ).values(),
    ],
    [data],
  );
  const classes = useMemo(
    () => [
      ...new Map(
        data.lessons
          .filter((l) => !courseId || l.classroom.courseId === courseId)
          .map((l) => [l.classId, { id: l.classId, name: l.classroom.name }]),
      ).values(),
    ],
    [data, courseId],
  );
  const scoped = data.lessons.filter(
    (l) =>
      (!courseId || l.classroom.courseId === courseId) &&
      (!classId || l.classId === classId) &&
      (!query.trim() ||
        `${l.classroom.name} ${l.classroom.code} ${l.code}`
          .toLowerCase()
          .includes(query.trim().toLowerCase())),
  );
  const pendingCount = scoped.filter((l) => !l.attendanceVersion).length;
  const visible = scoped.filter((l) =>
    show === "pending"
      ? !l.attendanceVersion
      : show === "done"
        ? l.attendanceVersion > 0
        : true,
  );
  const groups = useMemo(() => {
    const map = new Map<string, Lesson[]>();
    for (const l of visible) {
      const key = dayKey(l.startsAt, l.timezone);
      map.set(key, [...(map.get(key) ?? []), l]);
    }
    return [...map.entries()];
  }, [visible]);
  const zone = data.lessons[0]?.timezone ?? "UTC";
  const today = dayKey(data.now, zone);
  const yesterday = dayKey(new Date(now - 86400000).toISOString(), zone);
  const filtered = !!(query || courseId || classId || show !== "all");
  const chips: { id: Show; label: string; count: number }[] = [
    { id: "all", label: t("m03AttendanceFilterAll"), count: scoped.length },
    {
      id: "pending",
      label: t("m03AttendanceFilterPending"),
      count: pendingCount,
    },
    {
      id: "done",
      label: t("m03AttendanceFilterDone"),
      count: scoped.length - pendingCount,
    },
  ];
  return (
    <>
      <div className="flex flex-col gap-2 border-b p-3 xl:flex-row xl:items-center">
        <div className="flex shrink-0 gap-1 overflow-x-auto">
          {chips.map((chip) => (
            <button
              key={chip.id}
              type="button"
              aria-pressed={show === chip.id}
              onClick={() => setShow(chip.id)}
              className={cn(
                "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors",
                show === chip.id
                  ? "border-primary/40 bg-primary/10 text-primary"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              {chip.label}
              <span className="tabular-nums opacity-70">{chip.count}</span>
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-1 sm:items-center xl:justify-end">
          <div className="relative col-span-2 sm:min-w-0 sm:flex-1 xl:max-w-64">
            <Search
              aria-hidden
              className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t("m03AttendanceSearchLesson")}
              aria-label={t("m03AttendanceSearchLesson")}
              className="h-8 pl-8"
            />
          </div>
          <NativeSelect
            aria-label={t("m03AttendanceCourseFilter")}
            className="w-full sm:w-44"
            value={courseId}
            onChange={(event) => {
              setCourseId(event.target.value);
              setClassId("");
            }}
          >
            <NativeSelectOption value="">
              {t("m03AttendanceCourseFilter")}
            </NativeSelectOption>
            {courses.map((c) => (
              <NativeSelectOption key={c.id} value={c.id}>
                {c.name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <NativeSelect
            aria-label={t("m03AttendanceClassFilter")}
            className="w-full sm:w-44"
            value={classId}
            onChange={(event) => setClassId(event.target.value)}
          >
            <NativeSelectOption value="">
              {t("m03AttendanceClassFilter")}
            </NativeSelectOption>
            {classes.map((c) => (
              <NativeSelectOption key={c.id} value={c.id}>
                {c.name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
      </div>
      {!groups.length ? (
        <EmptyState
          mascot={filtered ? "thinking" : "empty"}
          title={t(
            filtered
              ? show === "pending" && !query && !courseId && !classId
                ? "m03AttendanceAllDone"
                : "m03AttendanceNoResult"
              : "m03AttendanceNoTasks",
          )}
          description={!filtered ? t("m03AttendanceNoDataHint") : undefined}
        />
      ) : (
        <div>
          {groups.map(([key, lessons]) => (
            <div key={key}>
              <h3 className="sticky top-0 z-10 border-b bg-muted/60 px-4 py-1.5 text-xs font-semibold text-muted-foreground backdrop-blur">
                {key === today
                  ? `${t("m03AttendanceToday")} · `
                  : key === yesterday
                    ? `${t("m03AttendanceYesterday")} · `
                    : ""}
                {format.dateTime(new Date(lessons[0]!.startsAt), {
                  weekday: "long",
                  day: "2-digit",
                  month: "2-digit",
                  year: "numeric",
                  timeZone: lessons[0]!.timezone,
                })}
              </h3>
              <ul className="divide-y">
                {lessons.map((l) => (
                  <LessonRow key={l.id} lesson={l} now={now} />
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

function LessonRow({ lesson: l, now }: { lesson: Lesson; now: number }) {
  const t = useTranslations();
  const format = useFormatter();
  const recorded = l.attendanceVersion > 0;
  const live = now < new Date(l.endsAt).getTime();
  const time = (iso: string) =>
    format.dateTime(new Date(iso), {
      timeStyle: "short",
      timeZone: l.timezone,
    });
  const rate =
    l.summary && l.summary.total
      ? Math.round((l.summary.present * 100) / l.summary.total)
      : null;
  return (
    <li className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/30">
      <div className="w-14 shrink-0 text-center sm:w-16">
        <p className="text-sm font-semibold tabular-nums">{time(l.startsAt)}</p>
        <p className="text-xs text-muted-foreground tabular-nums">
          {time(l.endsAt)}
        </p>
      </div>
      <span
        aria-hidden
        className={cn(
          "h-10 w-1 shrink-0 rounded-full",
          recorded ? "bg-emerald-500/70" : live ? "bg-primary" : "bg-amber-500",
        )}
      />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{l.classroom.name}</p>
        <p className="truncate text-xs text-muted-foreground">
          {l.classroom.course.name} · {l.code}
        </p>
        <div className="mt-1 flex flex-wrap items-center gap-1.5 sm:hidden">
          <State recorded={recorded} live={live} summary={l.summary} />
        </div>
      </div>
      <div className="hidden w-44 shrink-0 sm:block">
        <State recorded={recorded} live={live} summary={l.summary} />
        {recorded && rate !== null && (
          <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-muted">
            <span
              className="block h-full rounded-full bg-emerald-500"
              style={{ width: `${rate}%` }}
            />
          </div>
        )}
      </div>
      <Link
        href={`/giaovien/diem-danh/${l.id}`}
        className={cn(
          buttonVariants({
            variant: recorded ? "outline" : "default",
            size: "sm",
          }),
          "w-24 shrink-0",
        )}
      >
        {recorded ? t("m03AttendanceUpdate") : t("m03AttendanceTitle")}
      </Link>
    </li>
  );
}

function State({
  recorded,
  live,
  summary,
}: {
  recorded: boolean;
  live: boolean;
  summary: Lesson["summary"];
}) {
  const t = useTranslations();
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5 text-xs">
      {live && (
        <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 font-medium text-primary">
          <span className="size-1.5 animate-pulse rounded-full bg-primary" />
          {t("m03AttendanceInProgress")}
        </span>
      )}
      {recorded ? (
        <span className="rounded-full bg-emerald-500/12 px-2 py-0.5 font-medium text-emerald-700 dark:text-emerald-300">
          {summary
            ? t("m03AttendancePresentOf", {
                present: summary.present,
                total: summary.total,
              })
            : t("m03AttendanceFilterDone")}
        </span>
      ) : (
        <span className="rounded-full bg-amber-500/12 px-2 py-0.5 font-medium text-amber-700 dark:text-amber-300">
          {t("m03AttendanceFilterPending")}
        </span>
      )}
    </span>
  );
}
