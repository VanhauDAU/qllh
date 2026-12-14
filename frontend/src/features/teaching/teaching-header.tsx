"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { classAllows } from "@qllh/domain/client";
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

const COUNTDOWN_TONE = {
  teachStartsIn: "text-sky-800 dark:text-sky-300",
  teachTimeLeft: "text-primary",
  teachOvertime: "text-amber-800 dark:text-amber-300",
  teachNotMarked: "text-amber-800 dark:text-amber-300",
} as const;

export function TeachingHeader({
  lesson,
  classroom,
  now,
  online,
  updating,
  onChanged,
  onFinish,
  onAttendance,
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
  onAttendance: () => void;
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
    onAttendance,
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
  const shortDay = formatter.dateTime(new Date(lesson.startsAt), {
    weekday: "short",
    day: "numeric",
    month: "numeric",
    timeZone: lesson.timezone,
  });
  const startsAt = Date.parse(lesson.startsAt);
  const progress =
    lesson.status === "SCHEDULED" && now >= startsAt
      ? Math.min(1, (now - startsAt) / (Date.parse(lesson.endsAt) - startsAt))
      : null;
  const range = `${time.time(lesson.startsAt, lesson.timezone)}–${time.time(lesson.endsAt, lesson.timezone)}`;
  const location =
    lesson.mode === "ONLINE"
      ? t(lesson.meetingUrl ? "m03ScheduleOnline" : "m03ScheduleNoLink")
      : lesson.location || t("m03ScheduleInPerson");
  const actionList = lessonActions(lesson, {
    canPublish,
    canEdit: canChangeSchedule,
    canChangeVisibility: classAllows("scheduleVisibility", classroom.status),
  }).filter((action) => action !== primary || action === "complete");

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
          "h-11 rounded-xl px-3 motion-reduce:transition-none",
          primary === "room" ? "" : "bg-card max-sm:w-11 max-sm:px-0",
        )}
      >
        <Video aria-hidden />
        <span className={primary === "room" ? undefined : "max-sm:sr-only"}>
          {t("m03ScheduleOpenRoom")}
        </span>
      </a>
    ) : null;

  return (
    <div className="sticky top-16 z-10 -mx-1 -mt-3 min-w-0 bg-background px-1 py-3">
      <header className="relative grid min-w-0 gap-2 overflow-hidden rounded-2xl border bg-card bg-linear-to-br from-primary/15 via-primary/5 to-transparent p-3 text-card-foreground shadow-xs sm:px-4 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center lg:gap-x-5 lg:gap-y-1">
        <div className="flex min-w-0 items-center gap-2">
          <BackButton
            fallbackHref="/giaovien/lich-day"
            fallbackLabel={t("navSchedule")}
            className="mb-0 size-11 shrink-0 justify-center bg-card px-0 shadow-none [&>span:first-child]:bg-transparent [&>span:last-child]:sr-only"
          />
          <div className="min-w-0 flex-1">
            <h1
              className="line-clamp-2 text-base leading-snug font-semibold [overflow-wrap:anywhere] sm:line-clamp-1 sm:text-xl"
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
          <div className="grid min-w-0 justify-items-start gap-1 text-sm leading-tight sm:flex sm:flex-wrap sm:items-center sm:gap-x-3 lg:col-start-1 lg:row-start-2 lg:pl-13">
            <p
              className="font-medium tabular-nums"
              title={t("m03ScheduleTimezoneNote", {
                timezone: lesson.timezone,
              })}
            >
              <span className="whitespace-nowrap">{range}</span>
              <span className="text-muted-foreground">
                {/* Phòng học chỉ mở đúng ngày học: nhường chỗ của ngày cho nút. */}
                {roomLink ? null : (
                  <span className="whitespace-nowrap sm:hidden">
                    {" "}
                    · {shortDay}
                  </span>
                )}
                <span className="hidden sm:inline">
                  {" "}
                  · {day} · {location}
                </span>
              </span>
            </p>
            {/* Có dòng đếm giờ thì không cần thêm nhãn "Đã lên lịch". */}
            {countdown ? (
              <p
                aria-live="off"
                className={cn(
                  "inline-flex items-center gap-1.5 text-xs font-medium tabular-nums",
                  COUNTDOWN_TONE[countdown.key],
                )}
              >
                <span
                  aria-hidden
                  className="size-2 shrink-0 rounded-full bg-current"
                />
                {t(countdown.key, { count: countdown.count })}
              </p>
            ) : (
              <LessonStatusBadge status={lesson.status} />
            )}
            {lesson.hiddenFromSchedule ? (
              <span className="text-xs text-muted-foreground">
                {t("m03ScheduleLessonHidden")}
              </span>
            ) : null}
          </div>
          <div className="flex shrink-0 items-center gap-2 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:gap-3">
            {roomLink}
            {primary && primary !== "room" ? (
              <Button
                ref={mainButton}
                disabled={busy || !online}
                className="h-11 rounded-xl px-4 motion-reduce:transition-none"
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
        {progress !== null ? (
          <span
            aria-hidden
            className="absolute inset-x-0 bottom-0 h-1 bg-primary/10"
          >
            <span
              className={cn(
                "block h-full rounded-r-full",
                progress === 1 ? "bg-amber-500" : "bg-primary",
              )}
              style={{ width: `${progress * 100}%` }}
            />
          </span>
        ) : null}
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
