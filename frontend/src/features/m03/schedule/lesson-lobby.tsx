import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { getStudentActor } from "@qllh/backend/m02";
import { lessonLobby } from "@qllh/services";
import { buttonVariants } from "@qllh/ui/components/button";
import { MascotNotice } from "@/features/mascot";
import { PageHeader } from "@/features/portals/shared/page-header";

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
  const fmt = (value: Date | null) =>
    value
      ? new Intl.DateTimeFormat(locale, {
          weekday: "long",
          day: "2-digit",
          month: "2-digit",
          hour: "2-digit",
          minute: "2-digit",
          hourCycle: "h23",
          timeZone: lobby.timezone ?? undefined,
        }).format(new Date(value))
      : "";
  const key =
    reasonKey[lobby.outcome as keyof typeof reasonKey] ??
    "m03ScheduleLobbyLessonInactive";
  return (
    <>
      <PageHeader
        title={lobby.lesson?.className ?? t("m03ScheduleLobbyTitle")}
        description={
          lobby.lesson
            ? `${lobby.lesson.title || lobby.lesson.code} · ${fmt(lobby.startsAt)}`
            : undefined
        }
      />
      <MascotNotice
        variant={lobby.outcome === "ALLOWED" ? "coming" : "thinking"}
        title={t("m03ScheduleLobbyTitle")}
        description={t(key, {
          opensAt: fmt(lobby.opensAt),
          location: lobby.location ?? "",
        })}
      />
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        {lobby.outcome === "ALLOWED" || lobby.outcome === "NOT_OPEN" ? (
          <a
            href={`/api/m03/lessons/${encodeURIComponent(lessonId)}/join`}
            className={buttonVariants()}
          >
            {t("m03ScheduleJoin")}
          </a>
        ) : null}
        <a
          href="/hocvien/lich-hoc"
          className={buttonVariants({ variant: "outline" })}
        >
          {t("m03ScheduleBackToSchedule")}
        </a>
      </div>
    </>
  );
}
