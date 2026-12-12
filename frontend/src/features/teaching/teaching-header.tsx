"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { LoaderCircle, MoreHorizontal, Video } from "lucide-react";
import { Button, buttonVariants } from "@qllh/ui/components/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@qllh/ui/components/alert-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@qllh/ui/components/dropdown-menu";
import { cn } from "@qllh/ui/lib/utils";
import { attendanceHref } from "@/features/m03/attendance/links";
import {
  DESTRUCTIVE,
  lessonActions,
  useLessonActions,
  useLessonActionLabel,
  type LessonAction,
} from "@/features/m03/schedule/lesson-actions";
import {
  LessonStatusBadge,
  useLessonTime,
  type TeacherLesson,
} from "@/features/m03/schedule/schedule-parts";
import { BackButton } from "@/features/portals/shared/back-navigation";
import { lessonCountdown, teachingActions } from "./teaching-logic";

const confirmation = {
  publish: "teachPublishNotice",
  delete: "teachDeleteNotice",
} as const;

export function TeachingHeader({
  lesson,
  classroom,
  now,
  online,
  updating,
  onChanged,
  onFinish,
  renderFinishDialog,
  children,
}: {
  lesson: TeacherLesson;
  classroom: { name: string; status: string };
  now: number;
  online: boolean;
  updating: boolean;
  onChanged: () => unknown;
  onFinish: () => void;
  renderFinishDialog: (finalFocus: () => HTMLElement | null) => React.ReactNode;
  children: React.ReactNode;
}) {
  const t = useTranslations();
  const formatter = useFormatter();
  const time = useLessonTime();
  const label = useLessonActionLabel();
  const [confirm, setConfirm] = useState<keyof typeof confirmation | null>(
    null,
  );
  const mainButton = useRef<HTMLButtonElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const trigger = useRef<"main" | "menu">("menu");
  const finalFocus = () =>
    (trigger.current === "main" && mainButton.current) || menuButton.current;
  const actions = useLessonActions({
    now,
    onChanged,
    dialogFocus: finalFocus,
    teaching: true,
  });
  const busy = actions.pending || updating;
  const { primary, roomOpen, canChangeSchedule, canPublish } = teachingActions(
    lesson,
    classroom.status,
    now,
  );
  const countdown = lessonCountdown(lesson, now);
  const day = formatter.dateTime(new Date(lesson.startsAt), {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: lesson.timezone,
  });
  const range = `${time.time(lesson.startsAt, lesson.timezone)}–${time.time(lesson.endsAt, lesson.timezone)}`;
  const location =
    lesson.mode === "ONLINE"
      ? t(lesson.meetingUrl ? "m03ScheduleOnline" : "m03ScheduleNoLink")
      : lesson.location || t("m03ScheduleInPerson");
  const actionList = (
    canChangeSchedule
      ? lessonActions(lesson, { canPublish })
      : lesson.meetingUrl
        ? ["copyLink" as const]
        : []
  ).filter((action) => action !== primary || action === "complete");

  const run = (action: LessonAction, source: "main" | "menu") => {
    trigger.current = source;
    if (action === "complete" && source === "main") onFinish();
    else if (action === "publish" || action === "delete") setConfirm(action);
    else void actions.run(action, lesson);
  };
  const roomLink =
    roomOpen && lesson.meetingUrl ? (
      <a
        href={lesson.meetingUrl}
        target="_blank"
        rel="noopener noreferrer"
        className={cn(
          buttonVariants({
            variant: primary === "room" ? "default" : "outline",
          }),
          "h-auto min-h-11 max-w-28 px-2 text-center text-xs leading-tight whitespace-normal sm:max-w-none sm:text-sm motion-reduce:transition-none",
        )}
      >
        <Video aria-hidden className="hidden sm:block" />
        {t("m03ScheduleOpenRoom")}
      </a>
    ) : null;

  return (
    <div className="sticky top-16 z-10 min-w-0 border-b bg-background">
      <header className="grid min-w-0 gap-1 py-2 lg:grid-cols-[minmax(0,1fr)_auto] lg:gap-x-5">
        <div className="flex min-w-0 items-center gap-2">
          <BackButton
            fallbackHref="/giaovien/lich-day"
            fallbackLabel={t("navSchedule")}
            className="mb-0 size-11 shrink-0 justify-center px-0 shadow-none [&>span:first-child]:bg-transparent [&>span:last-child]:sr-only"
          />
          <div className="min-w-0 flex-1">
            <h1
              className="truncate text-base leading-tight font-semibold sm:text-xl"
              title={classroom.name}
            >
              {classroom.name}
            </h1>
            <p
              className="truncate text-xs text-muted-foreground"
              title={lesson.title ?? undefined}
            >
              {lesson.code}
              {lesson.title ? ` · ${lesson.title}` : ""}
            </p>
          </div>
          {/* Có dòng đếm giờ bên dưới thì không cần thêm nhãn "Đã lên lịch". */}
          {countdown ? null : <LessonStatusBadge status={lesson.status} />}
          <DropdownMenu>
            <DropdownMenuTrigger
              aria-label={t("m03ScheduleActionsFor", { code: lesson.code })}
              render={
                <Button
                  ref={menuButton}
                  variant="ghost"
                  size="icon"
                  className="size-11"
                />
              }
            >
              <MoreHorizontal aria-hidden />
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              className="max-w-[calc(100vw-2rem)] min-w-52 [&_[role=menuitem]]:min-h-11"
            >
              {actionList
                .filter((action) => !DESTRUCTIVE.has(action))
                .map((action) => (
                  <DropdownMenuItem
                    key={action}
                    disabled={busy || (!online && action !== "copyLink")}
                    onClick={() => run(action, "menu")}
                  >
                    {label(action, lesson, now)}
                  </DropdownMenuItem>
                ))}
              {lesson.status !== "DRAFT" ? (
                <DropdownMenuItem
                  render={
                    <Link href={attendanceHref(lesson.classId, lesson.id)} />
                  }
                >
                  {t("teachAttendanceDetail")}
                </DropdownMenuItem>
              ) : null}
              <DropdownMenuItem
                render={
                  <Link
                    href={`/giaovien/lop-hoc/${encodeURIComponent(lesson.classId)}`}
                  />
                }
              >
                {t("teachOpenClass")}
              </DropdownMenuItem>
              {actionList.some((action) => DESTRUCTIVE.has(action)) ? (
                <DropdownMenuSeparator />
              ) : null}
              {actionList
                .filter((action) => DESTRUCTIVE.has(action))
                .map((action) => (
                  <DropdownMenuItem
                    key={action}
                    variant="destructive"
                    disabled={busy || !online}
                    onClick={() => run(action, "menu")}
                  >
                    {label(action, lesson, now)}
                  </DropdownMenuItem>
                ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        <div className="flex min-w-0 items-center justify-between gap-2 lg:contents">
          <div className="min-w-0 text-xs leading-tight text-muted-foreground sm:text-sm lg:col-start-1 lg:row-start-2">
            <p
              className="font-medium text-foreground tabular-nums"
              title={t("m03ScheduleTimezoneNote", {
                timezone: lesson.timezone,
              })}
            >
              <span className="whitespace-nowrap">{range}</span>
              <span className="block sm:inline">
                <span aria-hidden className="hidden sm:inline">
                  {" "}
                  ·{" "}
                </span>
                {day}
              </span>
              <span className="hidden truncate sm:inline"> · {location}</span>
            </p>
            {countdown ? (
              <p aria-live="off" className="tabular-nums">
                {t(countdown.key, { count: countdown.count })}
              </p>
            ) : null}
          </div>
          <div className="flex shrink-0 items-center gap-2 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:gap-3">
            {roomLink}
            {primary && primary !== "room" ? (
              <Button
                ref={mainButton}
                disabled={busy || !online}
                className="h-auto min-h-11 max-w-28 px-2 text-center text-xs leading-tight whitespace-normal motion-reduce:transition-none sm:max-w-none sm:px-3 sm:text-sm"
                onClick={() => run(primary, "main")}
              >
                {busy ? (
                  <LoaderCircle
                    aria-hidden
                    className="motion-safe:animate-spin"
                  />
                ) : null}
                {primary === "complete"
                  ? t("teachFinish")
                  : label(primary, lesson, now)}
              </Button>
            ) : null}
          </div>
        </div>
      </header>
      {children}
      <AlertDialog
        open={Boolean(confirm)}
        onOpenChange={(open) => {
          if (!open && !busy) setConfirm(null);
        }}
      >
        <AlertDialogContent
          finalFocus={finalFocus}
          className="motion-reduce:animate-none [&_button]:min-h-11"
        >
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirm ? label(confirm, lesson, now) : ""}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirm ? t(confirmation[confirm]) : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>
              {t("actionCancel")}
            </AlertDialogCancel>
            <AlertDialogAction
              variant={confirm === "delete" ? "destructive" : "default"}
              disabled={busy || !online}
              onClick={async (event) => {
                event.preventDefault();
                if (confirm && (await actions.run(confirm, lesson)))
                  setConfirm(null);
              }}
            >
              {busy
                ? t("formSaving")
                : confirm
                  ? label(confirm, lesson, now)
                  : ""}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {actions.dialogs}
      {renderFinishDialog(finalFocus)}
    </div>
  );
}
