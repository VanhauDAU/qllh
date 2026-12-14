import Link from "next/link";
import { getTranslations } from "next-intl/server";
import {
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  CalendarX2,
  ChevronRight,
  Clock,
  FileText,
  FolderOpen,
  LifeBuoy,
  Link2,
  MailOpen,
  MapPin,
  School,
  Video,
} from "lucide-react";
import type { FormatGroup } from "@qllh/domain";
import {
  listMyApplications,
  listMyClasses,
  listMyDocuments,
  listMyInvitations,
  memberCalendar,
} from "@qllh/services";
import { buttonVariants } from "@qllh/ui/components/button";
import { cn } from "@qllh/ui/lib/utils";
import { Mascot } from "@/features/mascot";
import { feeText } from "@/features/m02/admissions/admission-badge";
import { MyClassGrid } from "@/features/m02/admissions/student/my-class-card";
import { formatIcon } from "@/features/m04/shared/format-meta";
import { DataPanel, EmptyState } from "../shared/data-panel";
import {
  Kpi,
  isActivityLesson,
  homeCalendarWindow,
  zonedDayKey,
  zonedHour,
} from "../shared/home-parts";
import {
  ActivityHeatmap,
  AttentionPanel,
  DateCell,
  HomeHero,
  QuickActions,
  StatusPill,
  TodayLessonCard,
  type AttentionItem,
} from "../shared/home-widgets";
import { TodayTimeline } from "../shared/today-timeline";
import { HomeDocumentsRetry } from "./home-documents-retry";
import { getViewer, getViewerStudentActor } from "../shared/viewer";
import { LiveRouterRefresh } from "@/features/realtime/use-live-refresh";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const UPCOMING_LIMIT = 6;
const CLASS_LIMIT = 4;
const DOCUMENT_LIMIT = 4;
const HEATMAP_WEEKS = 16;

type Calendar = Awaited<ReturnType<typeof memberCalendar>>;
type Lesson = Calendar["lessons"][number];

const lessonHref = (row: Lesson) =>
  `/hocvien/lop-hoc/${encodeURIComponent(row.membershipId)}?tab=lich-hoc`;
const joinHref = (row: Lesson) =>
  `/api/m03/lessons/${encodeURIComponent(row.id)}/join`;

/**
 * Trang Tổng quan của học viên, cùng bố cục với giáo viên: đầu trang trả lời
 * "hôm nay học gì, mấy giờ, vào lớp ở đâu"; cột phải là việc cần chú ý, tài
 * liệu mới và lối tắt; cột chính là lịch sắp tới, lịch hoạt động 16 tuần và
 * lớp đang học.
 */
export async function StudentHome() {
  const t = await getTranslations();
  const { profile, locale, timeZone } = await getViewer();
  const student = await getViewerStudentActor();
  if (!student) return null;
  const now = new Date();
  const { todayStart, tomorrowStart, weekEnd, heatFrom } = homeCalendarWindow(
    now,
    timeZone,
    HEATMAP_WEEKS,
  );

  const [calendar, classes, invitations, applications, documents] =
    await Promise.all([
      memberCalendar(student, {
        from: heatFrom.toISOString(),
        to: weekEnd.toISOString(),
      }),
      listMyClasses(student),
      listMyInvitations(student),
      listMyApplications(student),
      // Tài liệu chỉ là phần phụ: lỗi đọc không được làm hỏng trang chủ.
      listMyDocuments(student, {}).catch(() => null),
    ]);

  const openBefore = calendar.joinOpenBeforeMinutes * MINUTE;
  const closeAfter = calendar.joinCloseAfterMinutes * MINUTE;
  const all = calendar.lessons;
  const lessons = all.filter(
    (row) => row.membershipStatus === "ACTIVE" && row.startsAt >= todayStart,
  );
  const today = lessons.filter((row) => row.startsAt < tomorrowStart);
  const upcoming = lessons.filter(
    (row) => row.startsAt >= tomorrowStart && row.status === "SCHEDULED",
  );
  const studying = lessons.filter((row) => row.status !== "CANCELLED");
  const hours =
    Math.round(
      (studying.reduce(
        (sum, row) => sum + (row.endsAt.getTime() - row.startsAt.getTime()),
        0,
      ) /
        HOUR) *
        10,
    ) / 10;
  const joinable = (row: Lesson) =>
    row.status === "SCHEDULED" &&
    row.mode === "ONLINE" &&
    now.getTime() >= row.startsAt.getTime() - openBefore &&
    now.getTime() <= row.endsAt.getTime() + closeAfter;
  const next =
    lessons.find(
      (row) =>
        row.status === "SCHEDULED" &&
        row.endsAt.getTime() + closeAfter > now.getTime(),
    ) ?? null;

  // Lịch hoạt động: buổi đã học (không tính buổi hủy), mọi lớp kể cả lớp cũ.
  const heat = new Map<string, number>();
  for (const row of all) {
    if (!isActivityLesson(row, now)) continue;
    const key = zonedDayKey(row.startsAt, timeZone);
    heat.set(key, (heat.get(key) ?? 0) + 1);
  }
  const heatLessons = [...heat.values()].reduce((sum, value) => sum + value, 0);

  const time = new Intl.DateTimeFormat(locale, {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const range = (row: Lesson) =>
    `${time.format(row.startsAt)}–${time.format(row.endsAt)}`;
  const dayLabel = new Intl.DateTimeFormat(locale, {
    timeZone,
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  const dayShort = new Intl.DateTimeFormat(locale, {
    timeZone,
    day: "numeric",
    month: "numeric",
  });
  const weekdayShort = new Intl.DateTimeFormat(locale, {
    timeZone,
    weekday: "short",
  });
  const relative = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  const fromNow = (date: Date) => {
    const diff = date.getTime() - now.getTime();
    const minutes = Math.round(diff / MINUTE);
    if (Math.abs(minutes) < 60) return relative.format(minutes, "minute");
    const hoursLeft = Math.round(diff / HOUR);
    if (Math.abs(hoursLeft) < 24) return relative.format(hoursLeft, "hour");
    return relative.format(Math.round(diff / DAY), "day");
  };
  const place = (row: Lesson) =>
    row.mode === "ONLINE"
      ? t("m03ScheduleOnline")
      : row.location || t("m03ScheduleInPerson");

  const hour = zonedHour(now, timeZone);
  const greetingKey =
    hour < 11
      ? "teacherHomeMorning"
      : hour < 18
        ? "teacherHomeAfternoon"
        : "teacherHomeEvening";
  const studyingToday = today.filter((row) => row.status !== "CANCELLED");

  const activeClasses = classes.filter((row) => row.status === "ACTIVE");
  const pendingInvitations = invitations.filter(
    (row) => row.status === "PENDING",
  ).length;
  const pendingApplications = applications.filter((row) =>
    ["UNVERIFIED", "PENDING", "WAITLISTED"].includes(row.status),
  ).length;
  const conflicts = lessons.filter(
    (row) => row.conflict && row.status === "SCHEDULED",
  ).length;
  const cancelled = lessons.filter(
    (row) => row.status === "CANCELLED" && row.startsAt >= now,
  ).length;
  const attention: (AttentionItem & { count: number })[] = [
    {
      key: "invitations",
      count: pendingInvitations,
      icon: MailOpen,
      label: t("studentHomeInvitations", { count: pendingInvitations }),
      href: "/hocvien/lop-hoc",
      action: t("studentHomeActionReply"),
      urgent: true,
    },
    {
      key: "conflicts",
      count: conflicts,
      icon: AlertTriangle,
      label: t("studentHomeConflicts", { count: conflicts }),
      href: "/hocvien/lich-hoc",
      action: t("teacherHomeActionView"),
      urgent: true,
    },
    {
      key: "cancelled",
      count: cancelled,
      icon: CalendarX2,
      label: t("studentHomeCancelled", { count: cancelled }),
      href: "/hocvien/lich-hoc",
      action: t("teacherHomeActionView"),
    },
    {
      key: "applications",
      count: pendingApplications,
      icon: FileText,
      label: t("studentHomeApplications", { count: pendingApplications }),
      href: "/hocvien/lop-hoc#don-dang-ky",
      action: t("teacherHomeActionView"),
    },
  ].filter((item) => item.count > 0);

  const upcomingShown = upcoming.slice(0, UPCOMING_LIMIT);
  const shownClasses = [
    ...activeClasses,
    ...classes.filter((row) => row.status !== "ACTIVE"),
  ].slice(0, CLASS_LIMIT);
  const recentDocuments = documents?.items.slice(0, DOCUMENT_LIMIT) ?? [];

  return (
    <div className="grid gap-4">
      {/* Realtime (ADR 0012): tải lại khi có thông báo liên quan. */}
      <LiveRouterRefresh
        topics={[
          "schedule",
          "attendance",
          "absences",
          "feedback",
          "documents",
          "classes",
        ]}
      />
      <HomeHero
        date={dayLabel.format(now)}
        greeting={t(greetingKey, { name: profile?.name ?? "" })}
        headline={t("studentHomeHeadline", { count: studyingToday.length })}
        actions={
          <>
            <Link href="/hocvien/lich-hoc" className={buttonVariants()}>
              <CalendarDays aria-hidden />
              {t("teacherHomeViewWeek")}
            </Link>
            <Link
              href="/hocvien/lop-hoc"
              className={cn(
                buttonVariants({ variant: "outline" }),
                "bg-background/70",
              )}
            >
              <School aria-hidden />
              {t("navMyClasses")}
            </Link>
          </>
        }
      >
        {next || today.length ? (
          <div className="grid grid-cols-1 gap-3">
            {next ? (
              <NextLesson
                lesson={next}
                live={now >= next.startsAt && now < next.endsAt}
                joinable={joinable(next)}
                when={
                  now >= next.startsAt
                    ? t("m03ScheduleEndsIn", { time: fromNow(next.endsAt) })
                    : fromNow(next.startsAt)
                }
                day={dayLabel.format(next.startsAt)}
                range={range(next)}
                place={place(next)}
                opensHint={
                  next.mode === "ONLINE" && !joinable(next)
                    ? t("m03ScheduleJoinOpensAt", {
                        minutes: calendar.joinOpenBeforeMinutes,
                      })
                    : null
                }
              />
            ) : null}
            {today.length ? (
              <TodayTimeline
                lessons={today.map((row) => ({
                  id: row.id,
                  start: row.startsAt.toISOString(),
                  end: row.endsAt.toISOString(),
                  status: row.status,
                  label: `${range(row)} · ${row.className}`,
                }))}
                dayStart={todayStart.toISOString()}
                initialNow={now.toISOString()}
                timeZone={timeZone}
              >
                <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {today.map((row) => {
                    const live =
                      row.status === "SCHEDULED" &&
                      now >= row.startsAt &&
                      now < row.endsAt;
                    const ended = now >= row.endsAt;
                    return (
                      <TodayLessonCard
                        lessonId={row.id}
                        key={row.id}
                        time={range(row)}
                        name={row.className}
                        href={lessonHref(row)}
                        sub={[row.title || row.code, place(row)].join(" · ")}
                        modeIcon={row.mode === "ONLINE" ? Video : MapPin}
                        live={live}
                        dimmed={row.status === "CANCELLED" || ended}
                        status={
                          row.status === "CANCELLED" ? (
                            <StatusPill tone="danger">
                              {t("m03LessonCancelled")}
                            </StatusPill>
                          ) : live ? (
                            <StatusPill tone="primary">
                              {t("m03LessonOngoing")}
                            </StatusPill>
                          ) : ended || row.status === "COMPLETED" ? (
                            <StatusPill tone="muted">
                              {t("studentHomeEnded")}
                            </StatusPill>
                          ) : null
                        }
                        action={
                          joinable(row) ? (
                            <a
                              href={joinHref(row)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={cn(
                                buttonVariants({ size: "sm" }),
                                "w-full",
                              )}
                            >
                              <Video aria-hidden />
                              {t("m03ScheduleJoin")}
                            </a>
                          ) : null
                        }
                      />
                    );
                  })}
                </ul>
              </TodayTimeline>
            ) : null}
          </div>
        ) : null}
      </HomeHero>

      <div className="grid gap-4 xl:grid-cols-3 xl:items-start">
        {/* Cột phải: việc cần chú ý, tài liệu mới, lối tắt. */}
        <aside className="grid gap-4 md:grid-cols-2 md:items-start xl:sticky xl:top-20 xl:col-start-3 xl:row-start-1 xl:grid-cols-1">
          <AttentionPanel
            title={t("studentHomeAttention")}
            items={attention}
            emptyTitle={t("studentHomeAllClear")}
            emptyHint={t("studentHomeAllClearHint")}
          />
          <DataPanel
            title={t("studentHomeDocsTitle")}
            actions={
              <Link
                href="/hocvien/tai-lieu"
                className={buttonVariants({ variant: "ghost", size: "sm" })}
              >
                {t("studentHomeDocsAll")}
                <ChevronRight aria-hidden />
              </Link>
            }
          >
            {documents === null ? (
              <EmptyState
                title={t("studentHomeDocsError")}
                icon={FolderOpen}
                description={<HomeDocumentsRetry />}
              />
            ) : recentDocuments.length ? (
              <ul className="divide-y">
                {recentDocuments.map((row) => {
                  const Icon =
                    row.group === "LINK"
                      ? Link2
                      : formatIcon(row.group as FormatGroup | null);
                  return (
                    <li key={row.shareId}>
                      <Link
                        href="/hocvien/tai-lieu"
                        className="flex items-center gap-3 px-4 py-2.5 text-sm transition-colors outline-none hover:bg-muted/60 focus-visible:bg-muted/60"
                      >
                        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-accent text-accent-foreground">
                          <Icon aria-hidden className="size-4" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">
                            {row.title}
                          </span>
                          <span className="block truncate text-xs text-muted-foreground">
                            {row.className} · {fromNow(row.sharedAt)}
                          </span>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="px-4 py-5 text-sm text-muted-foreground">
                {t("studentHomeDocsEmpty")}
              </p>
            )}
          </DataPanel>
          <QuickActions
            title={t("teacherHomeQuickTitle")}
            items={[
              {
                href: "/hocvien/lich-hoc",
                icon: CalendarDays,
                label: t("navStudySchedule"),
              },
              {
                href: "/hocvien/lop-hoc",
                icon: School,
                label: t("navMyClasses"),
              },
              {
                href: "/hocvien/tai-lieu",
                icon: FolderOpen,
                label: t("navMaterials"),
              },
              {
                href: "/hocvien/support",
                icon: LifeBuoy,
                label: t("navSupport"),
              },
            ]}
          />
        </aside>

        <div className="grid min-w-0 gap-4 xl:col-span-2 xl:row-start-1">
          {/* Số liệu chính: 2 cột trên điện thoại, mỗi ô bấm được. */}
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Kpi
              href="/hocvien/lop-hoc"
              icon={School}
              label={t("studentHomeKpiClasses")}
              value={activeClasses.length}
            />
            <Kpi
              href="/hocvien/lich-hoc"
              icon={CalendarDays}
              label={t("studentHomeKpiLessons")}
              value={studying.length}
              detail={t("teacherHomeKpiHours", { hours })}
            />
            <Kpi
              href="/hocvien/tai-lieu"
              icon={FolderOpen}
              label={t("studentHomeKpiDocs")}
              value={documents?.items.length ?? "—"}
            />
            <Kpi
              href="/hocvien/lop-hoc#don-dang-ky"
              icon={FileText}
              label={t("studentHomeKpiApplications")}
              value={pendingApplications}
            />
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <DataPanel
              title={t("teacherHomeUpcoming")}
              description={t("studentHomeUpcomingHint")}
              actions={
                <Link
                  href="/hocvien/lich-hoc"
                  className={buttonVariants({ variant: "ghost", size: "sm" })}
                >
                  {t("teacherHomeViewWeekShort")}
                  <ChevronRight aria-hidden />
                </Link>
              }
            >
              {upcomingShown.length ? (
                <ul className="divide-y">
                  {upcomingShown.map((row) => (
                    <li key={row.id}>
                      <Link
                        href={lessonHref(row)}
                        className="flex items-center gap-3 px-4 py-2.5 text-sm transition-colors outline-none hover:bg-muted/60 focus-visible:bg-muted/60"
                      >
                        <DateCell
                          day={dayShort.format(row.startsAt)}
                          weekday={weekdayShort.format(row.startsAt)}
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">
                            {row.className}
                          </span>
                          <span className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
                            {row.mode === "ONLINE" ? (
                              <Video
                                aria-hidden
                                className="size-3.5 shrink-0"
                              />
                            ) : (
                              <MapPin
                                aria-hidden
                                className="size-3.5 shrink-0"
                              />
                            )}
                            <span className="truncate">
                              <span className="font-medium text-foreground/80 tabular-nums">
                                {range(row)}
                              </span>
                              {" · "}
                              {place(row)}
                            </span>
                          </span>
                        </span>
                        {row.conflict ? (
                          <AlertTriangle
                            aria-label={t("m03ScheduleStudentConflict")}
                            className="size-4 shrink-0 text-amber-600 dark:text-amber-300"
                          />
                        ) : null}
                      </Link>
                    </li>
                  ))}
                  {upcoming.length > UPCOMING_LIMIT ? (
                    <li>
                      <Link
                        href="/hocvien/lich-hoc"
                        className="block px-4 py-2.5 text-sm text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground"
                      >
                        {t("studentHomeUpcomingMore", {
                          count: upcoming.length - UPCOMING_LIMIT,
                        })}
                      </Link>
                    </li>
                  ) : null}
                </ul>
              ) : (
                <div className="flex items-center gap-3 px-4 py-5 text-sm text-muted-foreground">
                  <CalendarDays
                    aria-hidden
                    className="size-8 shrink-0 text-muted-foreground/60"
                  />
                  {t("studentHomeUpcomingEmpty")}
                </div>
              )}
            </DataPanel>

            <DataPanel
              title={t("studentHomeActivityTitle")}
              description={t("homeActivityHint", { weeks: HEATMAP_WEEKS })}
            >
              <div className="p-4">
                <ActivityHeatmap
                  counts={heat}
                  today={todayStart}
                  weeks={HEATMAP_WEEKS}
                  locale={locale}
                  timeZone={timeZone}
                  label={t("studentHomeActivityLabel", {
                    weeks: HEATMAP_WEEKS,
                    count: heatLessons,
                  })}
                  cellLabel={(date, count) =>
                    t("homeActivityCell", { date, count })
                  }
                  monthLabel={(month) => t("homeMonthShort", { month })}
                  legendLess={t("homeLegendLess")}
                  legendMore={t("homeLegendMore")}
                  summary={t("studentHomeActivitySummary", {
                    lessons: heatLessons,
                    days: heat.size,
                  })}
                />
              </div>
            </DataPanel>
          </div>

          {classes.length === 0 && pendingInvitations === 0 ? (
            <DataPanel>
              <div
                data-mascot-area=""
                className="flex flex-col items-center gap-3 px-6 py-10 text-center"
              >
                <Mascot state="empty" size="lg" interactive />
                <div className="max-w-md space-y-1">
                  <h2 className="text-base font-semibold">
                    {t("studentHomeNoClassTitle")}
                  </h2>
                  <p className="text-sm text-muted-foreground">
                    {t("studentHomeNoClassHint")}
                  </p>
                </div>
                <Link href="/hocvien/lop-hoc" className={buttonVariants()}>
                  <School aria-hidden />
                  {t("navMyClasses")}
                </Link>
              </div>
            </DataPanel>
          ) : shownClasses.length ? (
            <DataPanel
              title={t("navMyClasses")}
              actions={
                <Link
                  href="/hocvien/lop-hoc"
                  className={buttonVariants({ variant: "ghost", size: "sm" })}
                >
                  {t("studentHomeAllClasses")}
                  <ChevronRight aria-hidden />
                </Link>
              }
            >
              <div className="p-3 sm:p-4">
                <MyClassGrid
                  columns={2}
                  rows={shownClasses.map((row) => ({
                    membershipId: row.membershipId,
                    classId: row.classId,
                    className: row.className,
                    classCode: row.classCode,
                    courseName: row.courseName,
                    workspaceName: row.workspaceName,
                    status: row.status,
                    studentCode: row.studentCode,
                    mode: row.mode,
                    location: row.location,
                    expectedStart: row.expectedStart?.toISOString() ?? null,
                    expectedEnd: row.expectedEnd?.toISOString() ?? null,
                    plannedWeekdays: row.plannedWeekdays,
                    plannedStartTime: row.plannedStartTime,
                    plannedEndTime: row.plannedEndTime,
                    plannedSessions: row.plannedSessions,
                    fee: feeText(t, locale, row.fee, row.feeUnit),
                  }))}
                />
              </div>
            </DataPanel>
          ) : null}
        </div>
      </div>
    </div>
  );
}

/** Thẻ "Buổi học tiếp theo": to, rõ giờ, một nút vào lớp khi phòng đã mở. */
async function NextLesson({
  lesson,
  live,
  joinable,
  when,
  day,
  range,
  place,
  opensHint,
}: {
  lesson: Lesson;
  live: boolean;
  joinable: boolean;
  when: string;
  day: string;
  range: string;
  place: string;
  opensHint: string | null;
}) {
  const t = await getTranslations();
  const ModeIcon = lesson.mode === "ONLINE" ? Video : MapPin;
  return (
    <section className="flex min-w-0 flex-col gap-4 rounded-xl border bg-card/85 p-4 shadow-xs backdrop-blur-sm sm:flex-row sm:items-center">
      <div className="grid min-w-40 gap-0.5">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wide text-primary uppercase">
          {live ? (
            <span aria-hidden className="relative flex size-2">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-primary opacity-60 motion-reduce:animate-none" />
              <span className="relative inline-flex size-2 rounded-full bg-primary" />
            </span>
          ) : (
            <Clock aria-hidden className="size-3.5" />
          )}
          {live ? t("m03ScheduleLiveNow") : t("m03ScheduleNextLesson")}
        </span>
        <span className="text-2xl font-semibold tabular-nums first-letter:uppercase">
          {when}
        </span>
      </div>
      <div className="min-w-0 flex-1 border-t pt-3 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-5">
        <Link
          href={lessonHref(lesson)}
          className="block text-lg font-semibold wrap-anywhere hover:underline"
        >
          {lesson.className}
        </Link>
        <p className="text-sm wrap-anywhere text-muted-foreground">
          {[lesson.title || lesson.code, lesson.workspaceName]
            .filter(Boolean)
            .join(" · ")}
        </p>
        <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <span className="inline-flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1">
            <CalendarDays
              aria-hidden
              className="size-4 shrink-0 text-primary"
            />
            <span className="first-letter:uppercase">{day}</span>
            <span className="font-medium tabular-nums">{range}</span>
          </span>
          <span className="inline-flex min-w-0 items-center gap-1.5">
            <ModeIcon aria-hidden className="size-4 shrink-0 text-primary" />
            <span className="wrap-anywhere">{place}</span>
          </span>
        </p>
      </div>
      <div className="flex shrink-0 flex-col items-stretch gap-1.5 sm:items-end">
        {joinable ? (
          <a
            href={joinHref(lesson)}
            target="_blank"
            rel="noopener noreferrer"
            className={cn(
              buttonVariants(),
              "min-h-11 hover:bg-[var(--primary-hover)]",
            )}
          >
            <Video aria-hidden />
            {t("m03ScheduleJoin")}
          </a>
        ) : (
          <Link
            href={lessonHref(lesson)}
            className={cn(
              buttonVariants({ variant: "outline" }),
              "min-h-11 bg-background",
            )}
          >
            {t("studentHomeOpenClass")}
            <ArrowRight aria-hidden />
          </Link>
        )}
        {opensHint ? (
          <p className="max-w-56 text-xs text-muted-foreground sm:text-right">
            {opensHint}
          </p>
        ) : null}
      </div>
    </section>
  );
}
