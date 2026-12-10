"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import {
  CalendarDays,
  ClipboardCheck,
  Clock,
  ExternalLink,
  FileText,
  MapPin,
  NotebookPen,
  Video,
  XCircle,
} from "lucide-react";
import { Button, buttonVariants } from "@qllh/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@qllh/ui/components/dialog";
import { cn } from "@qllh/ui/lib/utils";
import {
  DESTRUCTIVE,
  lessonActions,
  useLessonActionLabel,
  type LessonAction,
} from "./lesson-actions";
import {
  LessonKindBadge,
  LessonStatusBadge,
  useLessonTime,
  type TeacherLesson,
} from "./schedule-parts";
import { LessonDocumentsSection } from "@/features/m04/library/lesson-documents";
import { LessonNoteSection } from "./lesson-note";
import { CATEGORY_STYLE, lessonCategory } from "./schedule-week";

/**
 * Chi tiết một buổi ngay trên trang Lịch dạy: thời gian, hình thức, nội dung
 * và toàn bộ thao tác (sửa, đánh dấu đã dạy, hủy/khôi phục, tạo buổi bù…)
 * — không phải chuyển sang tab Lịch học của lớp rồi tìm lại buổi.
 */
export function LessonDetailDialog({
  lesson,
  className,
  classCode,
  showClassLink = true,
  editable,
  canPublish,
  canTakeAttendance,
  now,
  onOpenChange,
  onAction,
}: {
  lesson: TeacherLesson;
  className: string;
  classCode: string;
  /** Ẩn link về trang lớp khi hộp được mở ngay trong trang lớp đó. */
  showClassLink?: boolean;
  editable: boolean;
  canPublish: boolean;
  /** Lớp `ACTIVE`/`COMPLETED`: server nhận điểm danh (ATTENDANCE_NOT_OPEN nếu không). */
  canTakeAttendance: boolean;
  now: number;
  onOpenChange: (open: boolean) => void;
  onAction: (action: LessonAction) => void;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const time = useLessonTime();
  const label = useLessonActionLabel();
  const actions = editable ? lessonActions(lesson, { canPublish }) : [];
  const main = actions.filter(
    (action) => !DESTRUCTIVE.has(action) && action !== "copyLink",
  );
  const danger = actions.filter((action) => DESTRUCTIVE.has(action));
  const start = new Date(lesson.startsAt);
  const end = new Date(lesson.endsAt);
  const minutes = Math.round((end.getTime() - start.getTime()) / 60_000);
  const live =
    lesson.status === "SCHEDULED" &&
    now >= start.getTime() &&
    now < end.getTime();
  const roomOpen =
    lesson.meetingUrl &&
    lesson.status === "SCHEDULED" &&
    now >= start.getTime() - 30 * 60_000 &&
    now < end.getTime();
  // Cùng điều kiện với `saveLessonAttendance`: buổi đã/đang diễn ra, chưa hủy.
  const attendanceLesson =
    canTakeAttendance &&
    (lesson.status === "SCHEDULED" || lesson.status === "COMPLETED");
  const attendanceOpen = attendanceLesson && now >= start.getTime();
  const viewerTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const day = new Intl.DateTimeFormat(locale, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: lesson.timezone,
  }).format(start);
  const facts = [
    {
      icon: CalendarDays,
      value: <span className="first-letter:uppercase">{day}</span>,
    },
    {
      icon: Clock,
      value: (
        <>
          <span className="font-medium tabular-nums">
            {time.time(lesson.startsAt, lesson.timezone)}–
            {time.time(lesson.endsAt, lesson.timezone)}
          </span>{" "}
          <span className="text-muted-foreground">
            ({t("m03ScheduleMinutes", { count: minutes })})
          </span>
          {lesson.timezone !== viewerTz ? (
            <span className="block text-xs text-muted-foreground">
              {t("m03ScheduleTimezoneNote", { timezone: lesson.timezone })}
            </span>
          ) : null}
        </>
      ),
    },
    {
      icon: lesson.mode === "ONLINE" ? Video : MapPin,
      value:
        lesson.mode === "ONLINE" ? (
          lesson.meetingUrl ? (
            <span className="flex flex-wrap items-center gap-x-2">
              {t("m03ScheduleOnline")}
              <button
                type="button"
                className="text-xs text-primary hover:underline"
                onClick={() => onAction("copyLink")}
              >
                {t("m03ScheduleCopyLink")}
              </button>
            </span>
          ) : (
            <span className="text-amber-700 dark:text-amber-300">
              {t("m03ScheduleNoLink")}
            </span>
          )
        ) : (
          lesson.location || t("m03ScheduleInPerson")
        ),
    },
  ];

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent
        closeLabel={t("modalClose")}
        className="max-h-[90dvh] gap-0 overflow-y-auto p-0 sm:max-w-lg"
      >
        <DialogHeader
          className={cn(
            "gap-2 border-b border-l-4 px-5 py-4",
            CATEGORY_STYLE[
              lessonCategory({
                cancelled: lesson.status === "CANCELLED",
                makeup: lesson.kind === "MAKEUP",
                mode: lesson.mode,
              })
            ].card,
          )}
        >
          <div className="flex flex-wrap items-center gap-2 pr-8 text-xs">
            {showClassLink ? (
              <Link
                href={`/giaovien/lop-hoc/${lesson.classId}?tab=lich-hoc`}
                className="inline-flex items-center gap-1 font-medium text-muted-foreground hover:text-foreground hover:underline"
              >
                {classCode} · {className}
                <ExternalLink aria-hidden className="size-3" />
              </Link>
            ) : (
              <span className="font-medium text-muted-foreground">
                {classCode} · {className}
              </span>
            )}
          </div>
          <DialogTitle
            className={cn(
              "text-lg",
              lesson.status === "CANCELLED" && "line-through",
            )}
          >
            {lesson.title || lesson.code}
          </DialogTitle>
          <DialogDescription className="flex flex-wrap items-center gap-2">
            <span className="font-mono">{lesson.code}</span>
            <LessonStatusBadge status={lesson.status} />
            <LessonKindBadge kind={lesson.kind} />
            {live ? (
              <span className="rounded-full bg-primary px-2 py-0.5 text-[10px] font-semibold text-primary-foreground uppercase">
                {t("m03ScheduleLive")}
              </span>
            ) : null}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 px-5 py-4">
          <ul className="grid gap-2.5 text-sm">
            {facts.map((fact, index) => (
              <li key={index} className="flex items-start gap-3">
                <fact.icon
                  aria-hidden
                  className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                />
                <div className="min-w-0">{fact.value}</div>
              </li>
            ))}
          </ul>
          {lesson.cancelReason ? (
            <p className="flex items-start gap-2 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
              <XCircle aria-hidden className="mt-0.5 size-4 shrink-0" />
              <span>
                {t("m03ScheduleCancelledBecause", {
                  reason: lesson.cancelReason,
                })}
              </span>
            </p>
          ) : null}
          {lesson.plan ? (
            <section className="grid gap-1">
              <h3 className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground uppercase">
                <FileText aria-hidden className="size-3.5" />
                {t("m03SchedulePlan")}
              </h3>
              <p className="text-sm whitespace-pre-wrap">{lesson.plan}</p>
            </section>
          ) : null}
          <LessonNoteSection lessonId={lesson.id} editable={editable} />
          <LessonDocumentsSection
            lessonId={lesson.id}
            lessonCode={lesson.code}
            editable={editable && lesson.status !== "CANCELLED"}
          />
          <Link
            href={`/giaovien/nhat-ky?lessonId=${encodeURIComponent(lesson.id)}`}
            className={buttonVariants({ variant: "outline" })}
          >
            <NotebookPen aria-hidden />
            {t("navJournal")}
          </Link>
          {roomOpen || attendanceOpen || main.length ? (
            <div className="flex flex-wrap gap-2">
              {roomOpen ? (
                <a
                  href={lesson.meetingUrl!}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={buttonVariants()}
                >
                  <Video aria-hidden />
                  {t("m03ScheduleOpenRoom")}
                </a>
              ) : null}
              {attendanceOpen ? (
                <Link
                  href={`/giaovien/diem-danh/${lesson.id}`}
                  className={buttonVariants({
                    variant: roomOpen ? "outline" : "default",
                  })}
                >
                  <ClipboardCheck aria-hidden />
                  {t("m03ScheduleTakeAttendance")}
                </Link>
              ) : null}
              {main.map((action) => (
                <Button
                  key={action}
                  variant={
                    !roomOpen && !attendanceOpen && action === main[0]
                      ? "default"
                      : "outline"
                  }
                  onClick={() => onAction(action)}
                >
                  {label(action, lesson, now)}
                </Button>
              ))}
            </div>
          ) : null}
          {attendanceLesson && !attendanceOpen ? (
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <ClipboardCheck aria-hidden className="size-3.5" />
              {t("m03ScheduleAttendanceNotYet")}
            </p>
          ) : null}
        </div>

        {danger.length ? (
          <DialogFooter className="m-0 flex-col items-stretch gap-2 border-t bg-muted/30 px-5 py-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-muted-foreground sm:max-w-64">
              {danger.includes("cancel")
                ? t("m03ScheduleCancelExplain")
                : t("m03ScheduleDeleteExplain")}
            </p>
            {danger.map((action) => (
              <Button
                key={action}
                variant="outline"
                className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
                onClick={() => onAction(action)}
              >
                {label(action, lesson, now)}
              </Button>
            ))}
          </DialogFooter>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
