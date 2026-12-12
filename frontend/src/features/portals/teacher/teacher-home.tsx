import { lessonHref } from "@/features/teaching/links";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import {
  AlertTriangle,
  BookOpen,
  CalendarDays,
  ChevronRight,
  Circle,
  CircleCheck,
  ClipboardCheck,
  FolderOpen,
  HardDrive,
  Inbox,
  ListOrdered,
  Mail,
  MapPin,
  MessageSquareWarning,
  MessageSquareHeart,
  UserRoundPlus,
  UserX,
  Users,
  UsersRound,
  Video,
} from "lucide-react";
import { FEEDBACK_INBOX_HREF } from "@/features/m04/feedback/links";
import {
  getAdmissionOverview,
  listLessons,
  teacherHomeInsights,
} from "@qllh/services";
import { buttonVariants } from "@qllh/ui/components/button";
import { cn } from "@qllh/ui/lib/utils";
import { admissionsHref } from "@/features/m02/admissions/teacher/routes";
import { DataPanel } from "@/features/portals/shared/data-panel";
import { formatBytes, toNumber } from "@/lib/format";
import {
  Kpi,
  startOfZonedDay,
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
import { getViewer, getViewerWorkspace } from "../shared/viewer";
import { EnrolmentChart } from "./enrolment-chart";
import { LiveRouterRefresh } from "@/features/realtime/use-live-refresh";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Mở nút "Vào phòng học" trước giờ bắt đầu (giống thẻ buổi tiếp theo). */
const ROOM_OPENS_BEFORE = 30 * 60_000;
const UPCOMING_LIMIT = 6;
const HEATMAP_WEEKS = 16;

type Workspace = NonNullable<Awaited<ReturnType<typeof getViewerWorkspace>>>;
type Calendar = Awaited<ReturnType<typeof listLessons>>;
type Lesson = Calendar["lessons"][number];

/**
 * Trang Tổng quan của giáo viên. Đầu trang trả lời "hôm nay dạy gì"; cột phải
 * là việc đang chờ (có nút đi thẳng tới chỗ làm) và lối tắt; cột chính là lịch
 * sắp tới, lịch hoạt động 16 tuần và biểu đồ ghi danh. Điện thoại xếp theo thứ
 * tự ưu tiên: hôm nay → cần xử lý → số liệu.
 */
export async function TeacherHome({ workspace }: { workspace: Workspace }) {
  const t = await getTranslations();
  const { actor, profile, locale, timeZone } = await getViewer();
  const now = new Date();
  const todayStart = startOfZonedDay(now, timeZone);
  const tomorrowStart = new Date(todayStart.getTime() + DAY);
  const weekEnd = new Date(todayStart.getTime() + 7 * DAY);
  const heatFrom = new Date(todayStart.getTime() - HEATMAP_WEEKS * 7 * DAY);

  // Lịch chỉ lấy 7 ngày tới; lịch hoạt động 16 tuần lấy mốc giờ riêng trong
  // `teacherHomeInsights` để buổi hôm nay không bị cắt khi workspace lớn.
  const [calendar, admissions, insights] = await Promise.all([
    listLessons(actor, {
      from: todayStart.toISOString(),
      to: weekEnd.toISOString(),
    }),
    getAdmissionOverview(actor, {}),
    teacherHomeInsights(actor, {
      activityFrom: heatFrom,
      activityTo: tomorrowStart,
    }),
  ]);

  const week = calendar.lessons.filter((row) => row.status !== "DRAFT");
  const today = week.filter((row) => row.startsAt < tomorrowStart);
  const upcoming = week.filter(
    (row) => row.startsAt >= tomorrowStart && row.status === "SCHEDULED",
  );
  const teaching = week.filter((row) => row.status !== "CANCELLED");
  const hours =
    Math.round(
      (teaching.reduce(
        (sum, row) => sum + (row.endsAt.getTime() - row.startsAt.getTime()),
        0,
      ) /
        HOUR) *
        10,
    ) / 10;

  const heat = new Map<string, number>();
  for (const startsAt of insights.activity) {
    const key = zonedDayKey(startsAt, timeZone);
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
  const place = (row: Lesson) =>
    row.mode === "ONLINE"
      ? row.meetingUrl
        ? t("m03ScheduleOnline")
        : t("m03ScheduleNoLink")
      : row.location || t("m03ScheduleInPerson");

  const hour = zonedHour(now, timeZone);
  const greetingKey =
    hour < 11
      ? "teacherHomeMorning"
      : hour < 18
        ? "teacherHomeAfternoon"
        : "teacherHomeEvening";
  const teachingToday = today.filter((row) => row.status !== "CANCELLED");
  const live = week.find(
    (row) =>
      row.status === "SCHEDULED" && now >= row.startsAt && now < row.endsAt,
  );
  const nextLesson = week.find(
    (row) => row.status === "SCHEDULED" && row.startsAt > now,
  );

  const pendingRequests = insights.pendingRequests;
  const oldest = (date: Date | null) =>
    date ? t("teacherHomeOldest", { date: dayShort.format(date) }) : undefined;
  const attention: (AttentionItem & { count: number })[] = [
    {
      key: "attendance",
      count: insights.unmarkedLessons.count,
      icon: ClipboardCheck,
      label: t("teacherHomeUnmarked", {
        count: insights.unmarkedLessons.count,
      }),
      detail: oldest(insights.unmarkedLessons.oldest),
      href: "/giaovien/diem-danh",
      action: t("teacherHomeActionAttendance"),
      urgent: true,
    },
    {
      key: "overdue",
      count: calendar.overdue,
      icon: AlertTriangle,
      label: t("teacherHomeOverdue", { count: calendar.overdue }),
      href: "/giaovien/lich-day",
      action: t("teacherHomeActionView"),
    },
    {
      key: "feedback",
      count: insights.lessonsAwaitingFeedback.count,
      icon: MessageSquareHeart,
      label: t("teacherHomeAwaitingFeedback", {
        count: insights.lessonsAwaitingFeedback.count,
      }),
      detail: oldest(insights.lessonsAwaitingFeedback.oldest),
      href: FEEDBACK_INBOX_HREF,
      action: t("teacherHomeActionFeedback"),
    },
    {
      key: "absences",
      count: insights.pendingAbsences,
      icon: UserX,
      label: t("teacherHomeAbsences", { count: insights.pendingAbsences }),
      href: "/giaovien/diem-danh?tab=bao-vang",
      action: t("teacherHomeActionReview"),
    },
    {
      key: "disputes",
      count: insights.openDisputes,
      icon: MessageSquareWarning,
      label: t("teacherHomeDisputes", { count: insights.openDisputes }),
      href: "/giaovien/diem-danh?tab=doi-soat",
      action: t("teacherHomeActionView"),
    },
    {
      key: "applications",
      count: admissions.applications.PENDING ?? 0,
      icon: Inbox,
      label: t("teacherHomeApplications", {
        count: admissions.applications.PENDING ?? 0,
      }),
      href: admissionsHref("applications", { status: "PENDING" }),
      action: t("teacherHomeActionReview"),
    },
    {
      key: "requests",
      count: pendingRequests,
      icon: UsersRound,
      label: t("teacherHomeRequests", { count: pendingRequests }),
      href: "/giaovien/hoc-vien?tab=yeu-cau",
      action: t("teacherHomeActionReview"),
    },
    {
      key: "waitlist",
      count: admissions.waiting,
      icon: ListOrdered,
      label: t("teacherHomeWaitlist", { count: admissions.waiting }),
      href: admissionsHref("waitlist"),
      action: t("teacherHomeActionView"),
    },
    {
      key: "invitations",
      count: admissions.pendingInvitations,
      icon: Mail,
      label: t("teacherHomeInvitations", {
        count: admissions.pendingInvitations,
      }),
      href: admissionsHref("invitations"),
      action: t("teacherHomeActionView"),
    },
  ].filter((item) => item.count > 0);

  const usage = workspace.usage;
  const setup = [
    {
      done: (usage?.courseCount ?? 0) > 0,
      label: t("teacherHomeSetupCourse"),
      href: "/giaovien/khoa-hoc",
    },
    {
      done: (usage?.classCount ?? 0) > 0,
      label: t("teacherHomeSetupClass"),
      href: "/giaovien/lop-hoc",
    },
    {
      done: (usage?.studentCount ?? 0) > 0,
      label: t("teacherHomeSetupStudents"),
      href: "/giaovien/tuyen-sinh",
    },
  ];
  const setupDone = setup.filter((step) => step.done).length;

  const storageUsed =
    toNumber(usage?.readyBytes) + toNumber(usage?.reservedBytes);
  const storageQuota = toNumber(workspace.limits?.storageBytes);
  const activeClasses = calendar.classes.filter(
    (row) => row.status === "ACTIVE",
  ).length;
  const upcomingShown = upcoming.slice(0, UPCOMING_LIMIT);

  return (
    <div className="grid gap-4">
      {/* Realtime (ADR 0012): tải lại khi có thông báo liên quan. */}
      <LiveRouterRefresh
        topics={[
          "admissions",
          "absences",
          "attendance",
          "membership",
          "schedule",
        ]}
      />
      <HomeHero
        date={dayLabel.format(now)}
        greeting={t(greetingKey, { name: profile?.name ?? "" })}
        headline={t("teacherHomeHeadline", { count: teachingToday.length })}
        detail={
          live
            ? t("teacherHomeLiveNow", {
                name: live.className ?? live.code,
                time: time.format(live.endsAt),
              })
            : nextLesson
              ? t("teacherHomeNextOn", {
                  when: `${dayLabel.format(nextLesson.startsAt)} · ${time.format(nextLesson.startsAt)} · ${nextLesson.className ?? nextLesson.code}`,
                })
              : null
        }
        actions={
          <>
            <Link href="/giaovien/lich-day" className={buttonVariants()}>
              <CalendarDays aria-hidden />
              {t("teacherHomeViewWeek")}
            </Link>
            <Link
              href="/giaovien/lop-hoc"
              className={cn(
                buttonVariants({ variant: "outline" }),
                "bg-background/70",
              )}
            >
              <Users aria-hidden />
              {t("teacherHomeOpenClasses")}
            </Link>
          </>
        }
      >
        {today.length ? (
          <TodayTimeline
            lessons={today.map((row) => ({
              id: row.id,
              start: row.startsAt.toISOString(),
              end: row.endsAt.toISOString(),
              status: row.status,
              label: `${range(row)} · ${row.className ?? row.code}`,
            }))}
            dayStart={todayStart.toISOString()}
            initialNow={now.toISOString()}
            timeZone={timeZone}
          >
            <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {today.map((row) => {
                const isLive =
                  row.status === "SCHEDULED" &&
                  now >= row.startsAt &&
                  now < row.endsAt;
                const roomOpen =
                  row.status === "SCHEDULED" &&
                  row.mode === "ONLINE" &&
                  row.meetingUrl &&
                  now.getTime() >= row.startsAt.getTime() - ROOM_OPENS_BEFORE &&
                  now < row.endsAt;
                const name = row.className ?? row.code;
                return (
                  <TodayLessonCard
                    lessonId={row.id}
                    key={row.id}
                    time={range(row)}
                    name={name}
                    href={lessonHref(row.id)}
                    hrefLabel={t("teacherHomeOpenLesson", { name })}
                    sub={[row.title || row.code, place(row)].join(" · ")}
                    modeIcon={row.mode === "ONLINE" ? Video : MapPin}
                    live={isLive}
                    dimmed={row.status === "CANCELLED" || now >= row.endsAt}
                    status={
                      row.status === "CANCELLED" ? (
                        <StatusPill tone="danger">
                          {t("m03LessonCancelled")}
                        </StatusPill>
                      ) : row.status === "COMPLETED" ? (
                        <StatusPill tone="done">
                          {t("m03LessonCompleted")}
                        </StatusPill>
                      ) : isLive ? (
                        <StatusPill tone="primary">
                          {t("m03LessonOngoing")}
                        </StatusPill>
                      ) : now >= row.endsAt ? (
                        <StatusPill tone="warn">
                          {t("teacherHomeNotMarked")}
                        </StatusPill>
                      ) : null
                    }
                    action={
                      roomOpen ? (
                        <a
                          href={row.meetingUrl!}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={cn(
                            buttonVariants({ size: "sm" }),
                            "w-full",
                          )}
                        >
                          <Video aria-hidden />
                          {t("m03ScheduleOpenRoom")}
                        </a>
                      ) : null
                    }
                  />
                );
              })}
            </ul>
          </TodayTimeline>
        ) : null}
      </HomeHero>

      {setupDone < setup.length ? (
        <DataPanel
          title={t("teacherHomeSetupTitle")}
          actions={
            <span className="text-sm text-muted-foreground tabular-nums">
              {t("teacherHomeSetupProgress", {
                done: setupDone,
                total: setup.length,
              })}
            </span>
          }
        >
          <ul className="grid divide-y sm:grid-cols-3 sm:divide-x sm:divide-y-0">
            {setup.map((step) => (
              <li key={step.href}>
                <Link
                  href={step.href}
                  className={cn(
                    "flex min-h-12 items-center gap-3 px-4 py-3 text-sm transition-colors outline-none hover:bg-muted/60 focus-visible:bg-muted/60",
                    step.done && "text-muted-foreground line-through",
                  )}
                >
                  {step.done ? (
                    <CircleCheck
                      aria-hidden
                      className="size-5 shrink-0 text-primary"
                    />
                  ) : (
                    <Circle
                      aria-hidden
                      className="size-5 shrink-0 text-muted-foreground"
                    />
                  )}
                  <span className="flex-1">{step.label}</span>
                  {step.done ? null : (
                    <ChevronRight
                      aria-hidden
                      className="size-4 text-muted-foreground"
                    />
                  )}
                </Link>
              </li>
            ))}
          </ul>
        </DataPanel>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-3 xl:items-start">
        {/* Cột phải: việc đang chờ và lối tắt; trên điện thoại đứng ngay sau đầu trang. */}
        <aside className="grid gap-4 md:grid-cols-2 md:items-start xl:sticky xl:top-20 xl:col-start-3 xl:row-start-1 xl:grid-cols-1">
          <AttentionPanel
            title={t("teacherHomeAttention")}
            items={attention}
            emptyTitle={t("teacherHomeAllClear")}
            emptyHint={t("teacherHomeAllClearHint")}
          />
          <QuickActions
            title={t("teacherHomeQuickTitle")}
            items={[
              {
                href: "/giaovien/lich-day",
                icon: CalendarDays,
                label: t("navSchedule"),
              },
              {
                href: "/giaovien/diem-danh",
                icon: ClipboardCheck,
                label: t("navAttendance"),
              },
              {
                href: FEEDBACK_INBOX_HREF,
                icon: MessageSquareHeart,
                label: t("navLessonFeedback"),
              },
              {
                href: "/giaovien/tai-lieu",
                icon: FolderOpen,
                label: t("navDocuments"),
              },
              {
                href: "/giaovien/khoa-hoc",
                icon: BookOpen,
                label: t("navCourses"),
              },
              {
                href: "/giaovien/tuyen-sinh",
                icon: UserRoundPlus,
                label: t("navAdmissions"),
              },
            ]}
          />
        </aside>

        <div className="grid min-w-0 gap-4 xl:col-span-2 xl:row-start-1">
          {/* Số liệu chính: 2 cột trên điện thoại, mỗi ô bấm được. */}
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Kpi
              href="/giaovien/lop-hoc"
              icon={Users}
              label={t("teacherHomeKpiClasses")}
              value={activeClasses}
            />
            <Kpi
              href="/giaovien/hoc-vien"
              icon={UsersRound}
              label={t("teacherHomeKpiStudents")}
              value={usage?.studentCount ?? 0}
            />
            <Kpi
              href="/giaovien/lich-day"
              icon={CalendarDays}
              label={t("teacherHomeKpiLessons")}
              value={teaching.length}
              detail={t("teacherHomeKpiHours", { hours })}
            />
            <Kpi
              href="/giaovien/workspace"
              icon={HardDrive}
              label={t("teacherHomeKpiStorage")}
              value={formatBytes(storageUsed, locale)}
              detail={
                storageQuota
                  ? t("teacherHomeKpiStorageOf", {
                      total: formatBytes(storageQuota, locale),
                    })
                  : undefined
              }
              ratio={storageQuota ? storageUsed / storageQuota : undefined}
            />
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <DataPanel
              title={t("teacherHomeUpcoming")}
              description={t("teacherHomeUpcomingHint")}
              actions={
                <Link
                  href="/giaovien/lich-day"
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
                        href={`/giaovien/lop-hoc/${row.classId}?tab=lich-hoc`}
                        className="flex items-center gap-3 px-4 py-2.5 text-sm transition-colors outline-none hover:bg-muted/60 focus-visible:bg-muted/60"
                      >
                        <DateCell
                          day={dayShort.format(row.startsAt)}
                          weekday={weekdayShort.format(row.startsAt)}
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">
                            {row.className ?? row.code}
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
                      </Link>
                    </li>
                  ))}
                  {upcoming.length > UPCOMING_LIMIT ? (
                    <li>
                      <Link
                        href="/giaovien/lich-day"
                        className="block px-4 py-2.5 text-sm text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground"
                      >
                        {t("teacherHomeUpcomingMore", {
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
                  {t("teacherHomeUpcomingEmpty")}
                </div>
              )}
            </DataPanel>

            <DataPanel
              title={t("teacherHomeActivityTitle")}
              description={t("homeActivityHint", { weeks: HEATMAP_WEEKS })}
            >
              <div className="p-4">
                <ActivityHeatmap
                  counts={heat}
                  today={todayStart}
                  weeks={HEATMAP_WEEKS}
                  locale={locale}
                  timeZone={timeZone}
                  label={t("teacherHomeActivityLabel", {
                    weeks: HEATMAP_WEEKS,
                    count: heatLessons,
                  })}
                  cellLabel={(date, count) =>
                    t("homeActivityCell", { date, count })
                  }
                  monthLabel={(month) => t("homeMonthShort", { month })}
                  legendLess={t("homeLegendLess")}
                  legendMore={t("homeLegendMore")}
                  summary={t("teacherHomeActivitySummary", {
                    lessons: heatLessons,
                    days: heat.size,
                  })}
                />
              </div>
            </DataPanel>
          </div>

          <DataPanel
            title={t("teacherHomeTrendTitle")}
            description={t("teacherHomeTrendHint")}
          >
            <EnrolmentChart
              joins={insights.joins.map((date) => date.toISOString())}
              applications={insights.applications.map((date) =>
                date.toISOString(),
              )}
              now={insights.now.toISOString()}
              timeZone={timeZone}
            />
          </DataPanel>
        </div>
      </div>
    </div>
  );
}
