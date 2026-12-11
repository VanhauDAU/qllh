"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import {
  CalendarClock,
  ChevronRight,
  ClipboardCheck,
  Gauge,
  ListChecks,
  MapPin,
  MessageSquareWarning,
  Radio,
  RefreshCw,
  Search,
  UserRoundX,
  Users,
  Video,
  X,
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
import { AlertSettings } from "./alert-settings";
import { attendanceHref } from "./links";
import { MARK_STYLE } from "./status";

type Summary = {
  /** Có mặt + đi muộn. */
  present: number;
  late: number;
  excused: number;
  unexcused: number;
  total: number;
};
type Lesson = {
  id: string;
  code: string;
  title: string | null;
  startsAt: string;
  endsAt: string;
  timezone: string;
  mode: "ONLINE" | "IN_PERSON";
  location: string | null;
  kind: "REGULAR" | "MAKEUP" | "EXTRA";
  attendanceVersion: number;
  classId: string;
  activeStudents: number;
  classroom: {
    name: string;
    code: string;
    courseId: string;
    course: { name: string };
  };
  summary: Summary | null;
};
type Tasks = {
  now: string;
  lessons: Lesson[];
  pendingLessons: number;
  pendingAbsences: number;
  openDisputes: number;
};
type Tab = "buoi-hoc" | "bao-vang" | "doi-soat";
type Show = "all" | "pending" | "live" | "done";
type Range = "all" | "today" | "7d" | "30d";
type Mode = "" | "ONLINE" | "IN_PERSON";
type Sort = "newest" | "oldest";
type Filters = {
  show: Show;
  query: string;
  courseId: string;
  classId: string;
  range: Range;
  mode: Mode;
  sort: Sort;
};
const TABS: Tab[] = ["buoi-hoc", "bao-vang", "doi-soat"];
const SHOWS: Show[] = ["all", "pending", "live", "done"];
const RANGES: Range[] = ["all", "today", "7d", "30d"];
const DEFAULT_FILTERS: Filters = {
  show: "all",
  query: "",
  courseId: "",
  classId: "",
  range: "all",
  mode: "",
  sort: "newest",
};
/** Buổi đã kết thúc quá 24 giờ mà chưa điểm danh coi là trễ hạn. */
const OVERDUE_MS = 86_400_000;
const DAY_MS = 86_400_000;

/** Khóa ngày yyyy-mm-dd theo múi giờ của buổi để nhóm danh sách. */
const dayKey = (iso: string, timeZone: string) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(iso));

/** Bộ lọc nằm trên URL để tải lại/chia sẻ link vẫn giữ nguyên. */
function readFilters(params: URLSearchParams): Filters {
  const show = params.get("trang-thai") as Show;
  const range = params.get("thoi-gian") as Range;
  const mode = params.get("hinh-thuc");
  return {
    show: SHOWS.includes(show) ? show : "all",
    query: params.get("q") ?? "",
    courseId: params.get("khoa") ?? "",
    classId: params.get("lop") ?? "",
    range: RANGES.includes(range) ? range : "all",
    mode: mode === "ONLINE" || mode === "IN_PERSON" ? mode : "",
    sort: params.get("sap-xep") === "oldest" ? "oldest" : "newest",
  };
}
function writeFilters(url: URL, f: Filters) {
  const set = (key: string, value: string, fallback: string) => {
    if (value && value !== fallback) url.searchParams.set(key, value);
    else url.searchParams.delete(key);
  };
  set("trang-thai", f.show, "all");
  set("q", f.query.trim(), "");
  set("khoa", f.courseId, "");
  set("lop", f.classId, "");
  set("thoi-gian", f.range, "all");
  set("hinh-thuc", f.mode, "");
  set("sap-xep", f.sort, "newest");
}

type Phase = "done" | "live" | "pending" | "overdue";
function phaseOf(l: Lesson, now: number): Phase {
  if (l.attendanceVersion > 0) return "done";
  if (now < new Date(l.endsAt).getTime()) return "live";
  if (now - new Date(l.endsAt).getTime() > OVERDUE_MS) return "overdue";
  return "pending";
}
const isLive = (l: Lesson, now: number) =>
  new Date(l.startsAt).getTime() <= now && now < new Date(l.endsAt).getTime();

export function TeacherAttendanceScreen() {
  const t = useTranslations();
  const errorText = useErrorText();
  const [tab, setTab] = useState<Tab>("buoi-hoc");
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
  // Cache: quay lại trang hiện danh sách việc ngay rồi làm mới ngầm.
  const tasks = useApiQuery<Tasks>("/api/m03/attendance/tasks");
  // Realtime (ADR 0012): tự tải lại khi có thông báo liên quan.
  useLiveRefresh(["attendance", "absences", "schedule"], () => tasks.refetch());
  const data = tasks.data ?? null;
  const error = !data && tasks.error ? errorText(tasks.error.code) : null;
  const load = () => tasks.refetch();
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const value = params.get("tab");
    // Đọc URL sau khi gắn để tránh lệch nội dung giữa máy chủ và trình duyệt.
    if (TABS.includes(value as Tab)) setTab(value as Tab);
    setFilters(readFilters(params));
  }, []);
  function sync(nextTab: Tab, nextFilters: Filters) {
    const url = new URL(window.location.href);
    if (nextTab === TABS[0]) url.searchParams.delete("tab");
    else url.searchParams.set("tab", nextTab);
    writeFilters(url, nextFilters);
    window.history.replaceState(null, "", url);
  }
  function pick(next: Tab) {
    setTab(next);
    sync(next, filters);
  }
  function filter(patch: Partial<Filters>) {
    const next = { ...filters, ...patch };
    setFilters(next);
    sync(tab, next);
  }
  function focusLessons(patch: Partial<Filters>) {
    const next = { ...DEFAULT_FILTERS, ...patch };
    setTab("buoi-hoc");
    setFilters(next);
    sync("buoi-hoc", next);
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
    <div className="@container space-y-4">
      <PageHeader
        title={t("m03AttendanceTitle")}
        description={t("m03AttendanceRecentHint")}
        actions={
          <>
            <AlertSettings />
            <Button
              variant="outline"
              size="sm"
              className="disabled:opacity-100"
              onClick={() => void load()}
              disabled={tasks.isFetching}
              aria-label={t("m03AttendanceRefresh")}
            >
              <RefreshCw
                aria-hidden
                className={cn(tasks.isFetching && "animate-spin")}
              />
              <span className="hidden sm:inline">
                {t("m03AttendanceRefresh")}
              </span>
            </Button>
          </>
        }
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
          <Overview data={data} onPick={focusLessons} />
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
            {tab === "buoi-hoc" && (
              <LessonList data={data} filters={filters} onFilter={filter} />
            )}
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

/* ---------- Tổng quan ---------- */

function Overview({
  data,
  onPick,
}: {
  data: Tasks;
  onPick: (patch: Partial<Filters>) => void;
}) {
  const t = useTranslations();
  const now = new Date(data.now).getTime();
  const live = data.lessons.filter((l) => isLive(l, now));
  const overdue = data.lessons.filter((l) => phaseOf(l, now) === "overdue");
  const recorded = data.lessons.filter((l) => l.attendanceVersion > 0);
  const totals = recorded.reduce(
    (acc, l) => ({
      present: acc.present + (l.summary?.present ?? 0),
      total: acc.total + (l.summary?.total ?? 0),
    }),
    { present: 0, total: 0 },
  );
  const rate = totals.total
    ? Math.round((totals.present * 100) / totals.total)
    : null;
  return (
    <div className="grid grid-cols-2 gap-2 sm:gap-3 @2xl:grid-cols-4">
      <Stat
        icon={ListChecks}
        tone={data.pendingLessons ? "amber" : "emerald"}
        label={t("m03AttendanceLessonsDue")}
        value={data.pendingLessons}
        detail={
          overdue.length
            ? t("m03AttendanceOverdueCount", { count: overdue.length })
            : t("m03AttendanceNoOverdue")
        }
        onClick={() => onPick({ show: "pending" })}
      />
      <Stat
        icon={Radio}
        tone={live.length ? "primary" : "muted"}
        label={t("m03AttendanceLiveNow")}
        value={live.length}
        detail={
          live[0] ? live[0].classroom.name : t("m03AttendanceNoLiveLesson")
        }
        pulse={live.length > 0}
        onClick={() => onPick({ show: "live" })}
      />
      <Stat
        icon={ClipboardCheck}
        tone="emerald"
        label={t("m03AttendanceRecorded30d")}
        value={recorded.length}
        detail={t("m03AttendanceRecordedHint")}
        onClick={() => onPick({ show: "done", range: "30d" })}
      />
      <Stat
        icon={Gauge}
        tone={rate === null ? "muted" : rate >= 80 ? "emerald" : "rose"}
        label={t("m03AttendanceRate30d")}
        value={rate === null ? "—" : `${rate}%`}
        detail={
          rate === null
            ? t("m03AttendanceNoRate")
            : t("m03AttendanceRateDetail", {
                present: totals.present,
                total: totals.total,
              })
        }
        ratio={rate === null ? undefined : rate / 100}
        onClick={() => onPick({ show: "done", range: "30d" })}
      />
    </div>
  );
}

const TONES = {
  primary: "bg-primary/10 text-emerald-800 dark:text-primary",
  amber: "bg-amber-500/12 text-amber-800 dark:text-amber-300",
  emerald: "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300",
  rose: "bg-rose-500/12 text-rose-700 dark:text-rose-300",
  muted: "bg-muted text-muted-foreground",
} as const;

function Stat({
  icon: Icon,
  tone,
  label,
  value,
  detail,
  ratio,
  pulse,
  onClick,
}: {
  icon: LucideIcon;
  tone: keyof typeof TONES;
  label: string;
  value: string | number;
  detail: string;
  ratio?: number;
  pulse?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex flex-col gap-2 rounded-2xl border bg-card p-3 text-left shadow-xs transition-colors outline-none hover:border-primary/40 focus-visible:ring-3 focus-visible:ring-ring/50 sm:p-4"
    >
      <span className="flex items-start justify-between gap-2">
        <span className="line-clamp-2 text-xs leading-snug font-medium text-muted-foreground sm:text-sm">
          {label}
        </span>
        <span
          className={cn(
            "relative grid size-8 shrink-0 place-items-center rounded-xl",
            TONES[tone],
          )}
        >
          <Icon aria-hidden className="size-4" />
          {pulse && (
            <span className="absolute -top-0.5 -right-0.5 size-2.5 rounded-full bg-primary ring-2 ring-card motion-safe:animate-pulse" />
          )}
        </span>
      </span>
      <span className="text-2xl font-semibold tabular-nums">{value}</span>
      {ratio !== undefined ? (
        <span
          aria-hidden
          className="h-1.5 overflow-hidden rounded-full bg-muted"
        >
          <span
            className={cn(
              "block h-full rounded-full",
              ratio >= 0.8 ? "bg-emerald-500" : "bg-rose-500",
            )}
            style={{ width: `${Math.min(100, Math.max(2, ratio * 100))}%` }}
          />
        </span>
      ) : null}
      <span className="flex items-center gap-1 truncate text-xs text-muted-foreground">
        <span className="truncate">{detail}</span>
        <ChevronRight
          aria-hidden
          className="ml-auto size-3.5 shrink-0 opacity-0 transition-opacity group-hover:opacity-100"
        />
      </span>
    </button>
  );
}

/* ---------- Danh sách buổi ---------- */

function LessonList({
  data,
  filters: f,
  onFilter,
}: {
  data: Tasks;
  filters: Filters;
  onFilter: (patch: Partial<Filters>) => void;
}) {
  const t = useTranslations();
  const format = useFormatter();
  const now = new Date(data.now).getTime();
  const zone = data.lessons[0]?.timezone ?? "UTC";
  const today = dayKey(data.now, zone);
  const yesterday = dayKey(new Date(now - DAY_MS).toISOString(), zone);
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
          .filter((l) => !f.courseId || l.classroom.courseId === f.courseId)
          .map((l) => [l.classId, { id: l.classId, name: l.classroom.name }]),
      ).values(),
    ],
    [data, f.courseId],
  );
  const needle = f.query.trim().toLowerCase();
  const scoped = data.lessons.filter((l) => {
    const start = new Date(l.startsAt).getTime();
    return (
      (!f.courseId || l.classroom.courseId === f.courseId) &&
      (!f.classId || l.classId === f.classId) &&
      (!f.mode || l.mode === f.mode) &&
      (f.range === "all" ||
        (f.range === "today"
          ? dayKey(l.startsAt, l.timezone) === today
          : now - start <= (f.range === "7d" ? 7 : 30) * DAY_MS)) &&
      (!needle ||
        `${l.classroom.name} ${l.classroom.code} ${l.code} ${l.title ?? ""} ${l.classroom.course.name}`
          .toLowerCase()
          .includes(needle))
    );
  });
  const counts = {
    all: scoped.length,
    pending: scoped.filter((l) => !l.attendanceVersion).length,
    live: scoped.filter((l) => isLive(l, now)).length,
    done: scoped.filter((l) => l.attendanceVersion > 0).length,
  };
  const visible = scoped
    .filter((l) =>
      f.show === "pending"
        ? !l.attendanceVersion
        : f.show === "live"
          ? isLive(l, now)
          : f.show === "done"
            ? l.attendanceVersion > 0
            : true,
    )
    .sort((a, b) => {
      const diff =
        new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime();
      return f.sort === "oldest" ? diff : -diff;
    });
  const groups: [string, Lesson[]][] = [];
  for (const l of visible) {
    const key = dayKey(l.startsAt, l.timezone);
    const last = groups.at(-1);
    if (last && last[0] === key) last[1].push(l);
    else groups.push([key, [l]]);
  }
  const narrowed = !!(
    needle ||
    f.courseId ||
    f.classId ||
    f.mode ||
    f.range !== "all"
  );
  const filtered = narrowed || f.show !== "all";
  const chips: { id: Show; label: string }[] = [
    { id: "all", label: t("m03AttendanceFilterAll") },
    { id: "pending", label: t("m03AttendanceFilterPending") },
    { id: "live", label: t("m03AttendanceInProgress") },
    { id: "done", label: t("m03AttendanceFilterDone") },
  ];
  const dayLabel = (key: string, l: Lesson) =>
    `${key === today ? `${t("m03AttendanceToday")} · ` : key === yesterday ? `${t("m03AttendanceYesterday")} · ` : ""}${format.dateTime(
      new Date(l.startsAt),
      {
        weekday: "long",
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        timeZone: l.timezone,
      },
    )}`;
  return (
    <>
      <div className="space-y-2 border-b p-3">
        <div className="flex flex-col gap-2 @3xl:flex-row @3xl:items-center">
          <div
            role="group"
            aria-label={t("m03AttendanceStatusFilter")}
            className="flex shrink-0 gap-1 overflow-x-auto"
          >
            {chips.map((chip) => (
              <button
                key={chip.id}
                type="button"
                aria-pressed={f.show === chip.id}
                onClick={() => onFilter({ show: chip.id })}
                className={cn(
                  "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors",
                  f.show === chip.id
                    ? "border-primary/40 bg-primary/10 text-primary"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                {chip.id === "live" && (
                  <span
                    aria-hidden
                    className={cn(
                      "size-1.5 rounded-full",
                      counts.live
                        ? "bg-primary motion-safe:animate-pulse"
                        : "bg-muted-foreground/40",
                    )}
                  />
                )}
                {chip.label}
                <span className="tabular-nums">{counts[chip.id]}</span>
              </button>
            ))}
          </div>
          <div className="relative min-w-0 @3xl:ml-auto @3xl:w-72">
            <Search
              aria-hidden
              className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              type="search"
              value={f.query}
              onChange={(event) => onFilter({ query: event.target.value })}
              placeholder={t("m03AttendanceSearchLesson")}
              aria-label={t("m03AttendanceSearchLesson")}
              className="h-8 pl-8"
            />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
          <NativeSelect
            aria-label={t("m03AttendanceCourseFilter")}
            className="w-full sm:w-44"
            value={f.courseId}
            onChange={(event) =>
              onFilter({ courseId: event.target.value, classId: "" })
            }
          >
            <NativeSelectOption value="">
              {t("m03AttendanceAllCourses")}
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
            value={f.classId}
            onChange={(event) => onFilter({ classId: event.target.value })}
          >
            <NativeSelectOption value="">
              {t("m03AttendanceAllClasses")}
            </NativeSelectOption>
            {classes.map((c) => (
              <NativeSelectOption key={c.id} value={c.id}>
                {c.name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <NativeSelect
            aria-label={t("m03AttendanceRangeFilter")}
            className="w-full sm:w-40"
            value={f.range}
            onChange={(event) =>
              onFilter({ range: event.target.value as Range })
            }
          >
            <NativeSelectOption value="all">
              {t("m03AttendanceRangeAll")}
            </NativeSelectOption>
            <NativeSelectOption value="today">
              {t("m03AttendanceToday")}
            </NativeSelectOption>
            <NativeSelectOption value="7d">
              {t("m03AttendanceRange7d")}
            </NativeSelectOption>
            <NativeSelectOption value="30d">
              {t("m03AttendanceRange30d")}
            </NativeSelectOption>
          </NativeSelect>
          <NativeSelect
            aria-label={t("m03AttendanceModeFilter")}
            className="w-full sm:w-40"
            value={f.mode}
            onChange={(event) => onFilter({ mode: event.target.value as Mode })}
          >
            <NativeSelectOption value="">
              {t("m03AttendanceAllModes")}
            </NativeSelectOption>
            <NativeSelectOption value="ONLINE">
              {t("m03ScheduleOnline")}
            </NativeSelectOption>
            <NativeSelectOption value="IN_PERSON">
              {t("m03ScheduleInPerson")}
            </NativeSelectOption>
          </NativeSelect>
          <NativeSelect
            aria-label={t("m03AttendanceSort")}
            className="w-full sm:w-40"
            value={f.sort}
            onChange={(event) => onFilter({ sort: event.target.value as Sort })}
          >
            <NativeSelectOption value="newest">
              {t("m03AttendanceSortNewest")}
            </NativeSelectOption>
            <NativeSelectOption value="oldest">
              {t("m03AttendanceSortOldest")}
            </NativeSelectOption>
          </NativeSelect>
          {filtered && (
            <Button
              variant="ghost"
              size="sm"
              className="col-span-2 justify-self-start sm:col-span-1"
              onClick={() => onFilter(DEFAULT_FILTERS)}
            >
              <X aria-hidden />
              {t("m03AttendanceClearFilter")}
            </Button>
          )}
          <span className="hidden text-xs text-muted-foreground sm:ml-auto sm:inline">
            {t("m03AttendanceShowing", {
              shown: visible.length,
              total: data.lessons.length,
            })}
          </span>
        </div>
      </div>
      {!groups.length ? (
        <EmptyState
          mascot={filtered ? "thinking" : "empty"}
          title={t(
            filtered
              ? f.show === "pending" && !narrowed
                ? "m03AttendanceAllDone"
                : "m03AttendanceNoResult"
              : "m03AttendanceNoTasks",
          )}
          description={!filtered ? t("m03AttendanceNoDataHint") : undefined}
        />
      ) : (
        <>
          {/* Vùng nội dung rộng: bảng nhiều cột. */}
          <div className="hidden overflow-x-auto @4xl:block">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/40 text-left text-xs font-medium whitespace-nowrap text-muted-foreground">
                  <th scope="col" className="w-28 px-4 py-2.5 font-medium">
                    {t("m03AttendanceColTime")}
                  </th>
                  <th scope="col" className="px-3 py-2.5 font-medium">
                    {t("m03AttendanceColClass")}
                  </th>
                  <th scope="col" className="px-3 py-2.5 font-medium">
                    {t("m03AttendanceColLesson")}
                  </th>
                  <th scope="col" className="px-3 py-2.5 font-medium">
                    {t("m03AttendanceColMode")}
                  </th>
                  <th
                    scope="col"
                    className="w-20 px-3 py-2.5 text-right font-medium"
                  >
                    {t("m03AttendanceColSize")}
                  </th>
                  <th scope="col" className="w-56 px-3 py-2.5 font-medium">
                    {t("m03AttendanceColResult")}
                  </th>
                  <th scope="col" className="w-36 px-3 py-2.5 font-medium">
                    {t("m03AttendanceColStatus")}
                  </th>
                  <th scope="col" className="w-28 px-4 py-2.5">
                    <span className="sr-only">
                      {t("m03AttendanceColAction")}
                    </span>
                  </th>
                </tr>
              </thead>
              {groups.map(([key, lessons]) => (
                <tbody key={key} className="divide-y border-b last:border-b-0">
                  <tr>
                    <th
                      scope="colgroup"
                      colSpan={8}
                      className="bg-muted/25 px-4 py-1.5 text-left text-xs font-semibold text-muted-foreground"
                    >
                      {dayLabel(key, lessons[0]!)}
                      <span className="ml-2 font-normal tabular-nums">
                        ·{" "}
                        {t("m03AttendanceLessonCount", {
                          count: lessons.length,
                        })}
                      </span>
                    </th>
                  </tr>
                  {lessons.map((l) => (
                    <LessonRow key={l.id} lesson={l} now={now} />
                  ))}
                </tbody>
              ))}
            </table>
          </div>
          {/* Vùng hẹp (điện thoại, máy tính bảng có thanh bên): thẻ. */}
          <div className="@4xl:hidden">
            {groups.map(([key, lessons]) => (
              <div key={key}>
                <h3 className="sticky top-0 z-10 border-b bg-muted/60 px-4 py-1.5 text-xs font-semibold text-muted-foreground backdrop-blur">
                  {dayLabel(key, lessons[0]!)}
                </h3>
                <ul className="divide-y">
                  {lessons.map((l) => (
                    <LessonCard key={l.id} lesson={l} now={now} />
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </>
      )}
    </>
  );
}

function useTime() {
  const format = useFormatter();
  return (iso: string, timeZone: string) =>
    format.dateTime(new Date(iso), { timeStyle: "short", timeZone });
}

function LessonRow({ lesson: l, now }: { lesson: Lesson; now: number }) {
  const time = useTime();
  const phase = phaseOf(l, now);
  return (
    <tr
      className={cn(
        "align-middle transition-colors hover:bg-muted/30",
        phase === "live" && "bg-primary/[0.04]",
      )}
    >
      <td className="px-4 py-3">
        <div className="flex items-center gap-2.5">
          <span
            aria-hidden
            className={cn("h-9 w-1 shrink-0 rounded-full", PHASE_BAR[phase])}
          />
          <div className="tabular-nums">
            <p className="font-semibold">{time(l.startsAt, l.timezone)}</p>
            <p className="text-xs text-muted-foreground">
              {time(l.endsAt, l.timezone)}
            </p>
          </div>
        </div>
      </td>
      <td className="max-w-56 px-3 py-3">
        <p className="truncate font-medium">{l.classroom.name}</p>
        <p className="truncate text-xs text-muted-foreground">
          {l.classroom.course.name}
        </p>
      </td>
      <td className="max-w-52 px-3 py-3">
        <p className="flex items-center gap-1.5">
          <span className="font-mono text-xs font-medium">{l.code}</span>
          <KindBadge kind={l.kind} />
        </p>
        {l.title && (
          <p className="truncate text-xs text-muted-foreground">{l.title}</p>
        )}
      </td>
      <td className="max-w-44 px-3 py-3">
        <ModeLabel lesson={l} />
      </td>
      <td className="px-3 py-3 text-right tabular-nums">
        <span className="inline-flex items-center gap-1">
          <Users aria-hidden className="size-3.5 text-muted-foreground" />
          {l.summary?.total ?? l.activeStudents}
        </span>
      </td>
      <td className="px-3 py-3">
        <ResultBar summary={l.summary} />
      </td>
      <td className="px-3 py-3">
        <PhaseBadge phase={phase} lesson={l} now={now} />
      </td>
      <td className="px-4 py-3 text-right">
        <ActionLink lesson={l} phase={phase} />
      </td>
    </tr>
  );
}

function LessonCard({ lesson: l, now }: { lesson: Lesson; now: number }) {
  const time = useTime();
  const phase = phaseOf(l, now);
  return (
    <li
      className={cn(
        "flex gap-3 px-4 py-3",
        phase === "live" && "bg-primary/[0.04]",
      )}
    >
      <span
        aria-hidden
        className={cn("w-1 shrink-0 rounded-full", PHASE_BAR[phase])}
      />
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{l.classroom.name}</p>
            <p className="truncate text-xs text-muted-foreground">
              {l.classroom.course.name}
            </p>
          </div>
          <PhaseBadge phase={phase} lesson={l} now={now} />
        </div>
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1 font-medium text-foreground tabular-nums">
            <CalendarClock aria-hidden className="size-3.5" />
            {time(l.startsAt, l.timezone)} – {time(l.endsAt, l.timezone)}
          </span>
          <span className="font-mono">{l.code}</span>
          <KindBadge kind={l.kind} />
          <span className="inline-flex items-center gap-1">
            <Users aria-hidden className="size-3.5" />
            {l.summary?.total ?? l.activeStudents}
          </span>
        </p>
        <ModeLabel lesson={l} />
        <div className="flex items-center gap-3 pt-0.5">
          <div className="min-w-0 flex-1">
            <ResultBar summary={l.summary} />
          </div>
          <ActionLink lesson={l} phase={phase} />
        </div>
      </div>
    </li>
  );
}

const PHASE_BAR: Record<Phase, string> = {
  done: "bg-emerald-500/70",
  live: "bg-primary",
  pending: "bg-amber-500",
  overdue: "bg-rose-500",
};

function PhaseBadge({
  phase,
  lesson,
  now,
}: {
  phase: Phase;
  lesson: Lesson;
  now: number;
}) {
  const t = useTranslations();
  const live = isLive(lesson, now);
  return (
    <span className="inline-flex shrink-0 flex-wrap items-center gap-1 text-xs font-medium">
      {live && (
        <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-emerald-800 dark:text-primary">
          <span className="size-1.5 rounded-full bg-primary motion-safe:animate-pulse" />
          {t("m03AttendanceInProgress")}
        </span>
      )}
      {phase === "done" ? (
        <span className="rounded-full bg-emerald-500/12 px-2 py-0.5 text-emerald-700 dark:text-emerald-300">
          {t("m03AttendanceFilterDone")}
        </span>
      ) : phase === "overdue" ? (
        <span className="rounded-full bg-rose-500/12 px-2 py-0.5 text-rose-700 dark:text-rose-300">
          {t("m03AttendanceOverdue")}
        </span>
      ) : (
        <span className="rounded-full bg-amber-500/12 px-2 py-0.5 text-amber-800 dark:text-amber-300">
          {t("m03AttendanceFilterPending")}
        </span>
      )}
    </span>
  );
}

function KindBadge({ kind }: { kind: Lesson["kind"] }) {
  const t = useTranslations();
  if (kind === "REGULAR") return null;
  return (
    <span className="rounded-md bg-violet-500/12 px-1.5 py-px text-[11px] font-medium text-violet-700 dark:text-violet-300">
      {t(kind === "MAKEUP" ? "m03ScheduleKindMakeup" : "m03ScheduleKindExtra")}
    </span>
  );
}

function ModeLabel({ lesson: l }: { lesson: Lesson }) {
  const t = useTranslations();
  const online = l.mode === "ONLINE";
  const Icon = online ? Video : MapPin;
  return (
    <p className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
      <Icon
        aria-hidden
        className={cn(
          "size-3.5 shrink-0",
          online
            ? "text-sky-600 dark:text-sky-400"
            : "text-orange-600 dark:text-orange-400",
        )}
      />
      <span className="shrink-0 font-medium text-foreground">
        {t(online ? "m03ScheduleOnline" : "m03ScheduleInPerson")}
      </span>
      {!online && l.location && (
        <span className="truncate" title={l.location}>
          · {l.location}
        </span>
      )}
    </p>
  );
}

const SEGMENTS = [
  ["PRESENT", "onTime"],
  ["LATE", "late"],
  ["EXCUSED_ABSENCE", "excused"],
  ["UNEXCUSED_ABSENCE", "unexcused"],
] as const;

function ResultBar({ summary }: { summary: Summary | null }) {
  const t = useTranslations();
  if (!summary || !summary.total)
    return <span className="text-xs text-muted-foreground">—</span>;
  const values = {
    onTime: summary.present - summary.late,
    late: summary.late,
    excused: summary.excused,
    unexcused: summary.unexcused,
  };
  const rate = Math.round((summary.present * 100) / summary.total);
  return (
    <div className="space-y-1">
      <div className="flex items-center gap-2">
        <div
          role="img"
          aria-label={t("m03AttendancePresentOf", {
            present: summary.present,
            total: summary.total,
          })}
          className="flex h-2 flex-1 overflow-hidden rounded-full bg-muted"
        >
          {SEGMENTS.map(([mark, key]) =>
            values[key] ? (
              <span
                key={key}
                className={MARK_STYLE[mark].solid}
                style={{ width: `${(values[key] * 100) / summary.total}%` }}
              />
            ) : null,
          )}
        </div>
        <span className="w-9 text-right text-xs font-semibold tabular-nums">
          {rate}%
        </span>
      </div>
      <div className="flex flex-wrap gap-x-2 text-[11px] text-muted-foreground tabular-nums">
        {SEGMENTS.map(([mark, key]) =>
          values[key] ? (
            <span
              key={key}
              className="inline-flex items-center gap-1"
              title={t(MARK_STYLE[mark].key)}
            >
              <span
                aria-hidden
                className={cn("size-1.5 rounded-full", MARK_STYLE[mark].solid)}
              />
              {values[key]} {t(MARK_STYLE[mark].short)}
            </span>
          ) : null,
        )}
      </div>
    </div>
  );
}

function ActionLink({ lesson: l, phase }: { lesson: Lesson; phase: Phase }) {
  const t = useTranslations();
  const recorded = phase === "done";
  return (
    <Link
      href={attendanceHref(l.classId, l.id)}
      className={cn(
        buttonVariants({
          variant: recorded ? "outline" : "default",
          size: "sm",
        }),
        "w-24 shrink-0",
      )}
    >
      {!recorded && <ClipboardCheck aria-hidden className="size-3.5" />}
      {recorded ? t("m03AttendanceUpdate") : t("m03AttendanceTitle")}
    </Link>
  );
}
