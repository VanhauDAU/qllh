import Link from "next/link";
import { getTranslations } from "next-intl/server";
import {
  AlertTriangle,
  BookOpen,
  CalendarDays,
  ChevronRight,
  CircleCheck,
  Circle,
  HardDrive,
  Inbox,
  ListOrdered,
  Mail,
  MapPin,
  UserRoundPlus,
  Users,
  UsersRound,
  Video,
  type LucideIcon,
} from "lucide-react";
import {
  getAdmissionOverview,
  listLessons,
  listMembershipRequests,
} from "@qllh/services";
import { buttonVariants } from "@qllh/ui/components/button";
import { cn } from "@qllh/ui/lib/utils";
import { Mascot } from "@/features/mascot";
import { admissionsHref } from "@/features/m02/admissions/teacher/routes";
import { DataPanel } from "@/features/portals/shared/data-panel";
import { formatBytes, toNumber } from "@/lib/format";
import { getViewer, getViewerWorkspace } from "../shared/viewer";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Mở nút "Vào phòng học" trước giờ bắt đầu (giống thẻ buổi tiếp theo). */
const ROOM_OPENS_BEFORE = 30 * 60_000;
const UPCOMING_LIMIT = 5;

type Workspace = NonNullable<Awaited<ReturnType<typeof getViewerWorkspace>>>;
type Calendar = Awaited<ReturnType<typeof listLessons>>;
type Lesson = Calendar["lessons"][number];

/** Nửa đêm (theo múi giờ người xem) của ngày chứa `date`. */
function startOfZonedDay(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
    hourCycle: "h23",
  }).formatToParts(date);
  const part = (type: string) =>
    Number(parts.find((item) => item.type === type)?.value ?? 0);
  const elapsed =
    (part("hour") * 3600 + part("minute") * 60 + part("second")) * 1000 +
    date.getMilliseconds();
  return new Date(date.getTime() - elapsed);
}

function zonedHour(date: Date, timeZone: string) {
  return Number(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      hour: "numeric",
      hourCycle: "h23",
    }).format(date),
  );
}

/**
 * Trang Tổng quan của giáo viên: trả lời ngay "hôm nay dạy gì" và "có gì cần
 * xử lý", kèm vài số liệu chính bấm được. Chỉ hiện mục có dữ liệu, không đổ
 * mọi thứ ra cùng lúc; điện thoại xếp theo thứ tự ưu tiên.
 */
export async function TeacherHome({ workspace }: { workspace: Workspace }) {
  const t = await getTranslations();
  const { actor, profile, locale, timeZone } = await getViewer();
  const now = new Date();
  const todayStart = startOfZonedDay(now, timeZone);
  const tomorrowStart = new Date(todayStart.getTime() + DAY);
  const weekEnd = new Date(todayStart.getTime() + 7 * DAY);

  const [calendar, admissions, requests] = await Promise.all([
    listLessons(actor, {
      from: todayStart.toISOString(),
      to: weekEnd.toISOString(),
    }),
    getAdmissionOverview(actor, {}),
    listMembershipRequests(actor),
  ]);

  const published = calendar.lessons.filter((row) => row.status !== "DRAFT");
  const today = published.filter((row) => row.startsAt < tomorrowStart);
  const upcoming = published.filter(
    (row) => row.startsAt >= tomorrowStart && row.status === "SCHEDULED",
  );
  const teaching = published.filter((row) => row.status !== "CANCELLED");
  const hours =
    Math.round(
      (teaching.reduce(
        (sum, row) => sum + (row.endsAt.getTime() - row.startsAt.getTime()),
        0,
      ) /
        HOUR) *
        10,
    ) / 10;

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

  const pendingRequests = requests.filter(
    (row) => row.status === "PENDING",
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
      key: "overdue",
      count: calendar.overdue,
      icon: AlertTriangle,
      label: t("teacherHomeOverdue", { count: calendar.overdue }),
      href: "/giaovien/lich-day",
      urgent: true,
    },
    {
      key: "applications",
      count: admissions.applications.PENDING ?? 0,
      icon: Inbox,
      label: t("teacherHomeApplications", {
        count: admissions.applications.PENDING ?? 0,
      }),
      href: admissionsHref("applications", { status: "PENDING" }),
    },
    {
      key: "requests",
      count: pendingRequests,
      icon: UsersRound,
      label: t("teacherHomeRequests", { count: pendingRequests }),
      href: "/giaovien/hoc-vien?tab=yeu-cau",
    },
    {
      key: "waitlist",
      count: admissions.waiting,
      icon: ListOrdered,
      label: t("teacherHomeWaitlist", { count: admissions.waiting }),
      href: admissionsHref("waitlist"),
    },
    {
      key: "invitations",
      count: admissions.pendingInvitations,
      icon: Mail,
      label: t("teacherHomeInvitations", {
        count: admissions.pendingInvitations,
      }),
      href: admissionsHref("invitations"),
    },
  ].filter((item) => item.count > 0);

  const usage = workspace.usage;
  const setup = [
    {
      done: (usage?.courseCount ?? 0) > 0,
      label: t("teacherHomeSetupCourse"),
      href: "/giaovien/khoa-hoc",
      icon: BookOpen,
    },
    {
      done: (usage?.classCount ?? 0) > 0,
      label: t("teacherHomeSetupClass"),
      href: "/giaovien/lop-hoc",
      icon: Users,
    },
    {
      done: (usage?.studentCount ?? 0) > 0,
      label: t("teacherHomeSetupStudents"),
      href: "/giaovien/tuyen-sinh",
      icon: UserRoundPlus,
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
  const upcomingDays = new Map<string, Lesson[]>();
  for (const row of upcomingShown) {
    const key = dayLabel.format(row.startsAt);
    upcomingDays.set(key, [...(upcomingDays.get(key) ?? []), row]);
  }
  const nextLesson = upcoming[0];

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
            {t("teacherHomeTodayCount", { count: teachingToday.length })}
            {attention.length
              ? ` · ${t("teacherHomeAttention").toLowerCase()}: ${attention.length}`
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

      <div className="grid gap-4 lg:grid-cols-3 lg:items-start">
        {/* Hôm nay: việc quan trọng nhất, luôn đứng đầu trên điện thoại. */}
        <DataPanel
          className="lg:col-span-2"
          title={t("teacherHomeToday")}
          actions={
            <Link
              href="/giaovien/lich-day"
              className={buttonVariants({ variant: "ghost", size: "sm" })}
            >
              {t("teacherHomeViewSchedule")}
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
                const roomOpen =
                  row.status === "SCHEDULED" &&
                  row.mode === "ONLINE" &&
                  row.meetingUrl &&
                  now.getTime() >= row.startsAt.getTime() - ROOM_OPENS_BEFORE &&
                  now < row.endsAt;
                const badge =
                  row.status === "CANCELLED"
                    ? {
                        text: t("m03LessonCancelled"),
                        tone: "bg-destructive/10 text-destructive",
                      }
                    : row.status === "COMPLETED"
                      ? {
                          text: t("m03LessonCompleted"),
                          tone: "bg-accent text-accent-foreground",
                        }
                      : live
                        ? {
                            text: t("m03LessonOngoing"),
                            tone: "bg-primary text-primary-foreground",
                          }
                        : now >= row.endsAt
                          ? {
                              text: t("teacherHomeNotMarked"),
                              tone: "bg-amber-100 text-amber-900 dark:bg-amber-400/15 dark:text-amber-200",
                            }
                          : null;
                const ModeIcon = row.mode === "ONLINE" ? Video : MapPin;
                const name = row.className ?? row.code;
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
                        row.status === "CANCELLED" &&
                          "text-muted-foreground line-through",
                      )}
                    >
                      {range(row)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <Link
                        href={`/giaovien/lop-hoc/${row.classId}?tab=lich-hoc`}
                        aria-label={t("teacherHomeOpenLesson", { name })}
                        className="block truncate font-medium hover:underline"
                      >
                        {name}
                      </Link>
                      <p className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
                        <ModeIcon aria-hidden className="size-3.5 shrink-0" />
                        <span className="truncate">
                          {[row.title || row.code, place(row)].join(" · ")}
                        </span>
                      </p>
                    </div>
                    {roomOpen ? (
                      <a
                        href={row.meetingUrl!}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={buttonVariants({ size: "sm" })}
                      >
                        <Video aria-hidden />
                        <span className="hidden sm:inline">
                          {t("m03ScheduleOpenRoom")}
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
              <div className="min-w-0 text-sm">
                <p className="font-medium">{t("teacherHomeTodayEmpty")}</p>
                {nextLesson ? (
                  <p className="text-muted-foreground first-letter:uppercase">
                    {t("teacherHomeNextOn", {
                      when: `${dayLabel.format(nextLesson.startsAt)} · ${time.format(nextLesson.startsAt)} · ${nextLesson.className ?? nextLesson.code}`,
                    })}
                  </p>
                ) : null}
              </div>
            </div>
          )}
        </DataPanel>

        {/* Cần xử lý: chỉ liệt kê việc thật sự đang chờ, mỗi dòng dẫn tới đúng chỗ. */}
        <DataPanel
          className="lg:col-start-3 lg:row-span-2 lg:row-start-1"
          title={t("teacherHomeAttention")}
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
                <p className="font-medium">{t("teacherHomeAllClear")}</p>
                <p className="text-muted-foreground">
                  {t("teacherHomeAllClearHint")}
                </p>
              </div>
            </div>
          )}
        </DataPanel>

        <DataPanel
          className="lg:col-span-2"
          title={t("teacherHomeUpcoming")}
          description={t("teacherHomeUpcomingHint")}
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
                          href={`/giaovien/lop-hoc/${row.classId}?tab=lich-hoc`}
                          className="flex items-center gap-3 rounded-lg text-sm outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
                        >
                          <span className="w-24 shrink-0 tabular-nums">
                            {range(row)}
                          </span>
                          <span className="min-w-0 flex-1 truncate font-medium">
                            {row.className ?? row.code}
                          </span>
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
                  href="/giaovien/lich-day"
                  className="block px-4 py-2.5 text-sm text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground"
                >
                  {t("teacherHomeUpcomingMore", {
                    count: upcoming.length - UPCOMING_LIMIT,
                  })}
                </Link>
              ) : null}
            </div>
          ) : (
            <p className="px-4 py-5 text-sm text-muted-foreground">
              {t("teacherHomeUpcomingEmpty")}
            </p>
          )}
        </DataPanel>
      </div>

      {/* Số liệu chính: nhỏ gọn, 2 cột trên điện thoại, mỗi ô bấm được. */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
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
    </div>
  );
}

function Kpi({
  href,
  icon: Icon,
  label,
  value,
  detail,
  ratio,
}: {
  href: string;
  icon: LucideIcon;
  label: string;
  value: string | number;
  detail?: string;
  ratio?: number;
}) {
  return (
    <Link
      href={href}
      className="group grid gap-1 rounded-xl border bg-card p-3 shadow-xs transition-colors outline-none hover:border-primary/40 focus-visible:ring-3 focus-visible:ring-ring/50 sm:p-4"
    >
      <span className="flex items-center gap-2 text-xs text-muted-foreground sm:text-sm">
        <Icon aria-hidden className="size-4 shrink-0 text-primary" />
        <span className="truncate">{label}</span>
      </span>
      <span className="flex items-baseline gap-1.5">
        <span className="text-xl font-semibold tabular-nums sm:text-2xl">
          {value}
        </span>
        {detail ? (
          <span className="truncate text-xs text-muted-foreground">
            {detail}
          </span>
        ) : null}
      </span>
      {ratio !== undefined ? (
        <span
          aria-hidden
          className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted"
        >
          <span
            className={cn(
              "block h-full rounded-full",
              ratio >= 0.8 ? "bg-destructive" : "bg-primary",
            )}
            style={{ width: `${Math.min(100, Math.max(2, ratio * 100))}%` }}
          />
        </span>
      ) : null}
    </Link>
  );
}
