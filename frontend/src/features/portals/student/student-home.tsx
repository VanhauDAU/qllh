import Link from "next/link";
import { getTranslations } from "next-intl/server";
import {
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  CalendarX2,
  ChevronRight,
  CircleCheck,
  Clock,
  FileText,
  MailOpen,
  MapPin,
  School,
  Video,
  type LucideIcon,
} from "lucide-react";
import {
  listMyApplications,
  listMyClasses,
  listMyInvitations,
  memberCalendar,
} from "@qllh/services";
import { buttonVariants } from "@qllh/ui/components/button";
import { cn } from "@qllh/ui/lib/utils";
import { Mascot } from "@/features/mascot";
import { feeText } from "@/features/m02/admissions/admission-badge";
import { MyClassGrid } from "@/features/m02/admissions/student/my-class-card";
import { DataPanel } from "../shared/data-panel";
import { Kpi, startOfZonedDay, zonedHour } from "../shared/home-parts";
import { getViewer, getViewerStudentActor } from "../shared/viewer";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const UPCOMING_LIMIT = 6;
const CLASS_LIMIT = 3;

type Calendar = Awaited<ReturnType<typeof memberCalendar>>;
type Lesson = Calendar["lessons"][number];

const lessonHref = (row: Lesson) =>
  `/hocvien/lop-hoc/${encodeURIComponent(row.membershipId)}?tab=lich-hoc`;
const joinHref = (row: Lesson) =>
  `/api/m03/lessons/${encodeURIComponent(row.id)}/join`;

/**
 * Trang Tổng quan của học viên: trả lời ngay "hôm nay học gì, mấy giờ, vào
 * lớp ở đâu" và "có gì cần làm" (lời mời, đơn đăng ký, buổi trùng/hủy). Cùng
 * bố cục với Tổng quan của giáo viên; điện thoại xếp theo thứ tự ưu tiên.
 */
export async function StudentHome() {
  const t = await getTranslations();
  const { profile, locale, timeZone } = await getViewer();
  const student = await getViewerStudentActor();
  if (!student) return null;
  const now = new Date();
  const todayStart = startOfZonedDay(now, timeZone);
  const tomorrowStart = new Date(todayStart.getTime() + DAY);
  const weekEnd = new Date(todayStart.getTime() + 7 * DAY);

  const [calendar, classes, invitations, applications] = await Promise.all([
    memberCalendar(student, {
      from: todayStart.toISOString(),
      to: weekEnd.toISOString(),
    }),
    listMyClasses(student),
    listMyInvitations(student),
    listMyApplications(student),
  ]);

  const openBefore = calendar.joinOpenBeforeMinutes * MINUTE;
  const closeAfter = calendar.joinCloseAfterMinutes * MINUTE;
  const lessons = calendar.lessons.filter(
    (row) => row.membershipStatus === "ACTIVE",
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
  const attention: {
    key: string;
    count: number;
    icon: LucideIcon;
    label: string;
    href: string;
    urgent?: boolean;
  }[] = [
    {
      key: "invitations",
      count: pendingInvitations,
      icon: MailOpen,
      label: t("studentHomeInvitations", { count: pendingInvitations }),
      href: "/hocvien/lop-hoc",
      urgent: true,
    },
    {
      key: "conflicts",
      count: conflicts,
      icon: AlertTriangle,
      label: t("studentHomeConflicts", { count: conflicts }),
      href: "/hocvien/lich-hoc",
      urgent: true,
    },
    {
      key: "cancelled",
      count: cancelled,
      icon: CalendarX2,
      label: t("studentHomeCancelled", { count: cancelled }),
      href: "/hocvien/lich-hoc",
    },
    {
      key: "applications",
      count: pendingApplications,
      icon: FileText,
      label: t("studentHomeApplications", { count: pendingApplications }),
      href: "/hocvien/lop-hoc#don-dang-ky",
    },
  ].filter((item) => item.count > 0);

  const upcomingShown = upcoming.slice(0, UPCOMING_LIMIT);
  const upcomingDays = new Map<string, Lesson[]>();
  for (const row of upcomingShown) {
    const key = dayLabel.format(row.startsAt);
    upcomingDays.set(key, [...(upcomingDays.get(key) ?? []), row]);
  }
  const shownClasses = [
    ...activeClasses,
    ...classes.filter((row) => row.status !== "ACTIVE"),
  ].slice(0, CLASS_LIMIT);

  return (
    <div className="grid gap-4">
      <header className="flex items-center justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <p className="text-sm text-muted-foreground first-letter:uppercase">
            {dayLabel.format(now)}
          </p>
          <h1 className="text-xl font-semibold tracking-tight text-balance sm:text-2xl">
            {t(greetingKey, { name: profile?.name ?? "" })}
          </h1>
          <p className="text-sm text-muted-foreground">
            {t("studentHomeTodayCount", { count: studyingToday.length })}
            {attention.length
              ? ` · ${t("studentHomeAttention").toLowerCase()}: ${attention.length}`
              : null}
          </p>
        </div>
        <Mascot
          state="idle"
          size="md"
          interactive
          className="hidden shrink-0 sm:block"
        />
      </header>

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

      {classes.length === 0 && pendingInvitations === 0 ? (
        <DataPanel>
          <div className="flex flex-col items-center gap-3 px-6 py-10 text-center">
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
      ) : null}

      <div className="grid gap-4 lg:grid-cols-3 lg:items-start">
        {/* Hôm nay: việc quan trọng nhất, luôn đứng đầu trên điện thoại. */}
        <DataPanel
          className="lg:col-span-2"
          title={t("teacherHomeToday")}
          actions={
            <Link
              href="/hocvien/lich-hoc"
              className={buttonVariants({ variant: "ghost", size: "sm" })}
            >
              {t("studentHomeViewSchedule")}
              <ChevronRight aria-hidden />
            </Link>
          }
        >
          {today.length ? (
            <ul className="divide-y">
              {today.map((row) => {
                const live =
                  row.status === "SCHEDULED" &&
                  now >= row.startsAt &&
                  now < row.endsAt;
                const ended = now >= row.endsAt;
                const badge =
                  row.status === "CANCELLED"
                    ? {
                        text: t("m03LessonCancelled"),
                        tone: "bg-destructive/10 text-destructive",
                      }
                    : live
                      ? {
                          text: t("m03LessonOngoing"),
                          tone: "bg-primary text-primary-foreground",
                        }
                      : ended || row.status === "COMPLETED"
                        ? {
                            text: t("studentHomeEnded"),
                            tone: "bg-muted text-muted-foreground",
                          }
                        : null;
                const ModeIcon = row.mode === "ONLINE" ? Video : MapPin;
                return (
                  <li
                    key={row.id}
                    className={cn(
                      "flex items-center gap-3 px-4 py-3",
                      live && "bg-primary/5",
                    )}
                  >
                    <div
                      className={cn(
                        "w-24 shrink-0 text-sm font-semibold tabular-nums",
                        (row.status === "CANCELLED" || ended) &&
                          "text-muted-foreground",
                        row.status === "CANCELLED" && "line-through",
                      )}
                    >
                      {range(row)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <Link
                        href={lessonHref(row)}
                        className="block truncate font-medium hover:underline"
                      >
                        {row.className}
                      </Link>
                      <p className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
                        <ModeIcon aria-hidden className="size-3.5 shrink-0" />
                        <span className="truncate">
                          {[row.title || row.code, place(row)].join(" · ")}
                        </span>
                      </p>
                    </div>
                    {joinable(row) ? (
                      <a
                        href={joinHref(row)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={buttonVariants({ size: "sm" })}
                      >
                        <Video aria-hidden />
                        <span className="hidden sm:inline">
                          {t("m03ScheduleJoin")}
                        </span>
                      </a>
                    ) : badge ? (
                      <span
                        className={cn(
                          "shrink-0 rounded-full px-2 py-0.5 text-xs font-medium",
                          badge.tone,
                        )}
                      >
                        {badge.text}
                      </span>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="flex items-center gap-3 px-4 py-5">
              <CalendarDays
                aria-hidden
                className="size-8 shrink-0 text-muted-foreground/60"
              />
              <p className="text-sm font-medium">
                {t("studentHomeTodayEmpty")}
              </p>
            </div>
          )}
        </DataPanel>

        {/* Cần chú ý: chỉ liệt kê việc thật sự đang chờ, mỗi dòng dẫn tới đúng chỗ. */}
        <DataPanel
          className="lg:col-start-3 lg:row-span-2 lg:row-start-1"
          title={t("studentHomeAttention")}
        >
          {attention.length ? (
            <ul className="divide-y">
              {attention.map((item) => (
                <li key={item.key}>
                  <Link
                    href={item.href}
                    className="flex min-h-12 items-center gap-3 px-4 py-3 text-sm transition-colors outline-none hover:bg-muted/60 focus-visible:bg-muted/60"
                  >
                    <span
                      className={cn(
                        "grid size-8 shrink-0 place-items-center rounded-lg",
                        item.urgent
                          ? "bg-amber-100 text-amber-900 dark:bg-amber-400/15 dark:text-amber-200"
                          : "bg-accent text-accent-foreground",
                      )}
                    >
                      <item.icon aria-hidden className="size-4" />
                    </span>
                    <span className="flex-1">{item.label}</span>
                    <ChevronRight
                      aria-hidden
                      className="size-4 shrink-0 text-muted-foreground"
                    />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <div className="flex items-center gap-3 px-4 py-5 text-sm">
              <CircleCheck
                aria-hidden
                className="size-8 shrink-0 text-primary"
              />
              <div>
                <p className="font-medium">{t("studentHomeAllClear")}</p>
                <p className="text-muted-foreground">
                  {t("studentHomeAllClearHint")}
                </p>
              </div>
            </div>
          )}
        </DataPanel>

        <DataPanel
          className="lg:col-span-2"
          title={t("teacherHomeUpcoming")}
          description={t("studentHomeUpcomingHint")}
        >
          {upcomingShown.length ? (
            <div className="divide-y">
              {[...upcomingDays].map(([day, rows]) => (
                <section key={day} className="px-4 py-3">
                  <h3 className="mb-1.5 text-xs font-semibold text-muted-foreground first-letter:uppercase">
                    {day}
                  </h3>
                  <ul className="grid gap-1.5">
                    {rows.map((row) => (
                      <li key={row.id}>
                        <Link
                          href={lessonHref(row)}
                          className="flex items-center gap-3 rounded-lg text-sm outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
                        >
                          <span className="w-24 shrink-0 tabular-nums">
                            {range(row)}
                          </span>
                          <span className="min-w-0 flex-1 truncate font-medium">
                            {row.className}
                          </span>
                          {row.conflict ? (
                            <AlertTriangle
                              aria-label={t("m03ScheduleStudentConflict")}
                              className="size-4 shrink-0 text-amber-600 dark:text-amber-300"
                            />
                          ) : null}
                          <span className="hidden shrink-0 text-xs text-muted-foreground sm:inline">
                            {place(row)}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
              {upcoming.length > UPCOMING_LIMIT ? (
                <Link
                  href="/hocvien/lich-hoc"
                  className="block px-4 py-2.5 text-sm text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground"
                >
                  {t("studentHomeUpcomingMore", {
                    count: upcoming.length - UPCOMING_LIMIT,
                  })}
                </Link>
              ) : null}
            </div>
          ) : (
            <p className="px-4 py-5 text-sm text-muted-foreground">
              {t("studentHomeUpcomingEmpty")}
            </p>
          )}
        </DataPanel>
      </div>

      {shownClasses.length ? (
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

      {/* Số liệu chính: nhỏ gọn, 2 cột trên điện thoại, mỗi ô bấm được. */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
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
          href="/hocvien/lop-hoc"
          icon={MailOpen}
          label={t("studentHomeKpiInvitations")}
          value={pendingInvitations}
        />
        <Kpi
          href="/hocvien/lop-hoc#don-dang-ky"
          icon={FileText}
          label={t("studentHomeKpiApplications")}
          value={pendingApplications}
        />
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
    <section
      data-mascot-area=""
      className="flex flex-col gap-4 overflow-hidden rounded-2xl border bg-linear-to-br from-primary/15 via-primary/5 to-transparent p-4 shadow-xs sm:flex-row sm:items-center sm:p-5"
    >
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
          className="block truncate text-lg font-semibold hover:underline"
        >
          {lesson.className}
        </Link>
        <p className="truncate text-sm text-muted-foreground">
          {[lesson.title || lesson.code, lesson.workspaceName]
            .filter(Boolean)
            .join(" · ")}
        </p>
        <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <span className="inline-flex items-center gap-1.5 first-letter:uppercase">
            <CalendarDays aria-hidden className="size-4 text-primary" />
            <span className="first-letter:uppercase">{day}</span>
            <span className="font-medium tabular-nums">{range}</span>
          </span>
          <span className="inline-flex min-w-0 items-center gap-1.5">
            <ModeIcon aria-hidden className="size-4 shrink-0 text-primary" />
            <span className="truncate">{place}</span>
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
