"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button, buttonVariants } from "@qllh/ui/components/button";
import { cn } from "@qllh/ui/lib/utils";
import { lessonHref } from "@/features/teaching/links";
import { apiRequest } from "@/lib/api-client";
import { useApiQuery } from "@/lib/api-query";
import { columnSummary, type GridMatrix } from "../attendance/grid/grid-logic";
import { ReasonDialog, type TeacherLesson } from "./schedule-parts";

export function completeLesson(
  lesson: Pick<TeacherLesson, "id" | "version">,
  reason: string,
) {
  return apiRequest(
    `/api/m03/lessons/${encodeURIComponent(lesson.id)}/complete`,
    {
      body: { expectedVersion: lesson.version, ...(reason ? { reason } : {}) },
    },
  );
}

export type AttendanceGap = {
  /** Học viên chưa có kết quả điểm danh. */
  count: number;
  /** Chưa lưu cho ai trong buổi. */
  none: boolean;
  /** Đã tới giờ nên điểm danh được ngay. */
  open: boolean;
};

/** null = không thiếu gì (kể cả buổi không có học viên cần điểm danh). */
export function attendanceGap(
  matrix: GridMatrix,
  lessonId: string,
): AttendanceGap | null {
  const index = matrix.lessons.findIndex((item) => item.id === lessonId);
  const lesson = matrix.lessons[index];
  if (!lesson) return null;
  const { eligible, saved } = columnSummary(lesson, matrix.rows, index, {});
  return saved < eligible
    ? { count: eligible - saved, none: !saved, open: lesson.state === "open" }
    : null;
}

/**
 * Đánh dấu đã dạy từ Lịch học và menu trang buổi. Chưa điểm danh vẫn kết thúc
 * được (Audit 06, D11) nhưng phải nói rõ và đưa tới chỗ điểm danh.
 */
export function CompleteLessonDialog({
  lesson,
  now,
  title,
  teaching,
  finalFocus,
  onAttendance,
  onClose,
  onDone,
}: {
  lesson: TeacherLesson;
  now: number;
  title: string;
  teaching: boolean;
  finalFocus?: () => HTMLElement | null;
  /** Đang ở trang buổi: chuyển tới phần điểm danh thay vì mở trang. */
  onAttendance?: () => void;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations();
  const query = useApiQuery<GridMatrix>(
    `/api/m03/classes/${encodeURIComponent(lesson.classId)}/attendance/matrix?lessonId=${encodeURIComponent(lesson.id)}`,
    { networkMode: "always" },
  );
  // Chỉ tin kết quả vừa đọc, không dùng bản cũ trong lúc tải hay khi lỗi.
  const checking = query.isFetching;
  const failed = !checking && query.isError;
  const gap =
    !checking && !failed && query.data
      ? attendanceGap(query.data, lesson.id)
      : null;

  return (
    <ReasonDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={title}
      description={t(
        teaching ? "teachMarkedDoneNotice" : "m03ScheduleCompleteHint",
      )}
      finalFocus={finalFocus}
      teaching={teaching}
      submitLabel={gap ? t("m03ScheduleCompleteAnyway") : title}
      unavailable={checking}
      primaryAction={
        !gap?.open ? undefined : onAttendance ? (
          <Button
            type="button"
            className="min-h-11"
            onClick={() => {
              onClose();
              onAttendance();
            }}
          >
            {t("m04FbAttendance")}
          </Button>
        ) : (
          <Link
            href={lessonHref(lesson.id)}
            className={cn(buttonVariants(), "min-h-11")}
          >
            {t("m04FbAttendance")}
          </Link>
        )
      }
      reasonRequired={new Date(lesson.endsAt).getTime() > now}
      successText={t("actionDone")}
      onSubmit={(reason) => completeLesson(lesson, reason)}
      onDone={onDone}
    >
      <div role="status" className="text-sm empty:hidden">
        {checking ? (
          <p className="text-muted-foreground">
            {t("m03ScheduleCheckingAttendance")}
          </p>
        ) : failed ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p>{t("m03ScheduleAttendanceUnknown")}</p>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => void query.refetch()}
            >
              {t("retry")}
            </Button>
          </div>
        ) : gap ? (
          <div className="rounded-lg bg-amber-500/10 px-3 py-2.5 text-amber-900 dark:text-amber-200">
            <p className="font-medium">
              {gap.none
                ? t("m03ScheduleNoAttendance")
                : t("m03ScheduleAttendanceMissing", { count: gap.count })}
            </p>
            <p>{t("m03ScheduleNoAttendanceHint")}</p>
          </div>
        ) : null}
      </div>
    </ReasonDialog>
  );
}
