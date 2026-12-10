import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import {
  ArrowLeft,
  BookOpen,
  CalendarDays,
  Clock,
  MapPin,
  Video,
} from "lucide-react";
import { getStudentActor } from "@qllh/backend/m02";
import { lessonLobby } from "@qllh/services";
import { buttonVariants } from "@qllh/ui/components/button";
import { cn } from "@qllh/ui/lib/utils";
import { Mascot } from "@/features/mascot";

const reasonKey = {
  ALLOWED: "m03ScheduleLobbyAllowed",
  NOT_OPEN: "m03ScheduleLobbyNotOpen",
  CLOSED: "m03ScheduleLobbyClosed",
  NO_LINK: "m03ScheduleLobbyNoLink",
  IN_PERSON: "m03ScheduleLobbyInPerson",
  LESSON_INACTIVE: "m03ScheduleLobbyLessonInactive",
  MEMBERSHIP_INACTIVE: "m03ScheduleLobbyMembershipInactive",
  CLASS_INACTIVE: "m03ScheduleLobbyClassInactive",
  WORKSPACE_INACTIVE: "m03ScheduleLobbyClassInactive",
  ACCOUNT_INACTIVE: "m03ScheduleLobbyAccountInactive",
} as const;

/** Nhãn trạng thái phòng học ở đầu thẻ. */
const statusKey: Partial<Record<keyof typeof reasonKey, string>> = {
  ALLOWED: "studentLobbyOpen",
  NOT_OPEN: "studentLobbyNotOpen",
  CLOSED: "studentLobbyClosed",
  IN_PERSON: "studentLobbyInPerson",
};

/**
 * Trang chờ "Vào lớp" (M03-D10): khi chưa/không thể vào, giải thích lý do và
 * giờ mở cửa theo giờ lớp. Không bao giờ hiện link họp ở đây.
 */
export async function LessonLobby({ lessonId }: { lessonId: string }) {
  const t = await getTranslations();
  const locale = await getLocale();
  const actor = await getStudentActor(await headers());
  const lobby = await lessonLobby(actor, lessonId);
  if (!lobby) notFound();
  const timeZone = lobby.timezone ?? undefined;
  const fmt = (value: Date | null) =>
    value
      ? new Intl.DateTimeFormat(locale, {
          weekday: "long",
          day: "2-digit",
          month: "2-digit",
          hour: "2-digit",
          minute: "2-digit",
          hourCycle: "h23",
          timeZone,
        }).format(new Date(value))
      : "";
  const day = (value: Date) =>
    new Intl.DateTimeFormat(locale, {
      weekday: "long",
      day: "numeric",
      month: "long",
      timeZone,
    }).format(new Date(value));
  const clock = (value: Date) =>
    new Intl.DateTimeFormat(locale, {
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      timeZone,
    }).format(new Date(value));
  const outcome = lobby.outcome as keyof typeof reasonKey;
  const key = reasonKey[outcome] ?? "m03ScheduleLobbyLessonInactive";
  const status = statusKey[outcome] ?? "studentLobbyUnavailable";
  const canJoin = outcome === "ALLOWED" || outcome === "NOT_OPEN";
  const tone =
    outcome === "ALLOWED"
      ? "bg-primary text-primary-foreground"
      : outcome === "NOT_OPEN" || outcome === "IN_PERSON"
        ? "bg-accent text-accent-foreground"
        : "bg-muted text-muted-foreground";
  const ModeIcon = lobby.mode === "ONLINE" ? Video : MapPin;
  const classHref = lobby.lesson
    ? `/hocvien/lop-hoc/${encodeURIComponent(lobby.lesson.membershipId)}`
    : null;

  return (
    <div className="mx-auto grid max-w-2xl gap-4">
      <Link
        href="/hocvien/lich-hoc"
        className="inline-flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft aria-hidden className="size-4" />
        {t("m03ScheduleBackToSchedule")}
      </Link>
      <section
        data-mascot-area=""
        className="overflow-hidden rounded-2xl border bg-card text-card-foreground shadow-xs"
      >
        <div className="flex flex-col items-center gap-3 border-b bg-linear-to-br from-primary/15 via-primary/5 to-transparent px-5 py-6 text-center sm:px-8">
          <Mascot
            state={outcome === "ALLOWED" ? "celebrate" : "thinking"}
            size="lg"
            interactive
          />
          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold",
              tone,
            )}
          >
            {outcome === "ALLOWED" ? (
              <span
                aria-hidden
                className="size-1.5 rounded-full bg-primary-foreground"
              />
            ) : (
              <Clock aria-hidden className="size-3.5" />
            )}
            {t(status)}
          </span>
          <h1 className="text-2xl font-semibold tracking-tight text-balance">
            {lobby.lesson?.className ?? t("m03ScheduleLobbyTitle")}
          </h1>
          {lobby.lesson ? (
            <p className="text-sm text-muted-foreground">
              {lobby.lesson.title || lobby.lesson.code}
            </p>
          ) : null}
          <p className="max-w-md text-sm text-balance">
            {t(key, {
              opensAt: fmt(lobby.opensAt),
              location: lobby.location ?? "",
            })}
          </p>
        </div>
        <ul className="grid gap-4 p-5 sm:grid-cols-2 sm:px-8">
          {lobby.startsAt ? (
            <Fact
              icon={CalendarDays}
              label={t("studentLobbyWhen")}
              value={
                <>
                  <span className="first-letter:uppercase">
                    {day(lobby.startsAt)}
                  </span>
                  <span className="block tabular-nums">
                    {clock(lobby.startsAt)}
                    {lobby.endsAt ? `–${clock(lobby.endsAt)}` : null}
                  </span>
                </>
              }
            />
          ) : null}
          <Fact
            icon={ModeIcon}
            label={t("m02AdmissionsMode")}
            value={
              lobby.mode === "ONLINE"
                ? t("m03ScheduleOnline")
                : lobby.location || t("m03ScheduleInPerson")
            }
          />
          {lobby.opensAt && lobby.mode === "ONLINE" ? (
            <Fact
              icon={Clock}
              label={t("studentLobbyOpensAt")}
              value={<span className="tabular-nums">{fmt(lobby.opensAt)}</span>}
            />
          ) : null}
          {lobby.lesson?.workspaceName ? (
            <Fact
              icon={BookOpen}
              label={t("studentClassWorkspace")}
              value={lobby.lesson.workspaceName}
            />
          ) : null}
        </ul>
        <div className="flex flex-col-reverse gap-2 border-t bg-muted/30 p-4 sm:flex-row sm:justify-end sm:px-8">
          {classHref ? (
            <Link
              href={classHref}
              className={cn(buttonVariants({ variant: "outline" }), "min-h-11")}
            >
              {t("m03StudentClassOpen")}
            </Link>
          ) : null}
          {canJoin ? (
            <a
              href={`/api/m03/lessons/${encodeURIComponent(lessonId)}/join`}
              className={cn(buttonVariants(), "min-h-11")}
            >
              <Video aria-hidden />
              {t("m03ScheduleJoin")}
            </a>
          ) : null}
        </div>
      </section>
    </div>
  );
}

function Fact({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof Clock;
  label: string;
  value: React.ReactNode;
}) {
  return (
    <li className="flex min-w-0 items-start gap-2.5">
      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
        <Icon aria-hidden className="size-4" />
      </span>
      <div className="min-w-0">
        <p className="text-xs text-muted-foreground">{label}</p>
        <div className="text-sm font-medium break-words">{value}</div>
      </div>
    </li>
  );
}
