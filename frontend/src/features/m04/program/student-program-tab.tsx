"use client";
import { useSearchParams } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { BookMarked, ChevronLeft, ChevronRight, Paperclip } from "lucide-react";
import { Button } from "@qllh/ui/components/button";
import { Skeleton } from "@qllh/ui/components/skeleton";
import { cn } from "@qllh/ui/lib/utils";
import { MascotNotice } from "@/features/mascot";
import { useQueryNavigate } from "@/features/portals/shared/query-link";
import { useLiveRefresh } from "@/features/realtime/use-live-refresh";
import { useErrorText } from "@/lib/api-client";
import { useApiQuery } from "@/lib/api-query";
import { MemberLessonAssignments } from "@/features/m05/assignments/member-lesson-assignments";
import { MemberDocumentsList } from "../library/member-documents";
import { memberProgramHref } from "./links";
import { card, PlanView } from "./plan-view";
import { OVERVIEW, ProgramNav } from "./program-nav";
import type { MemberProgram } from "./types";

/**
 * Tab Chương trình trong lớp của học viên (ADR 0013, Q06/Q09): chỉ đọc. Tổng
 * quan lớp và tài liệu của lớp ở "Tổng quát"; mỗi buổi có giáo án (không có
 * ghi chú riêng của giáo viên) và tài liệu của buổi. Thay tab Tài liệu cũ.
 */
export function StudentProgramTab({ membershipId }: { membershipId: string }) {
  const t = useTranslations();
  const format = useFormatter();
  const errorText = useErrorText();
  const navigate = useQueryNavigate();
  const params = useSearchParams();
  const query = useApiQuery<MemberProgram>(
    `/api/m04/me/classes/${encodeURIComponent(membershipId)}/program`,
  );
  // Giáo viên sửa giáo án/tổng quan lớp, dời/hủy/công bố buổi, hoặc đổi trạng
  // thái học của học viên: tự cập nhật (gộp nhịp tự lưu của giáo viên — chờ lâu
  // hơn mặc định để không tải lại liên tục khi đang gõ).
  useLiveRefresh(
    ["documents", "program", "schedule", "membership", "assignments"],
    () => query.refetch(),
    { delayMs: 3000 },
  );
  // Vừa mất quyền xem lớp: không để lại bản đã tải trước đó trên màn hình.
  const data =
    query.error?.code === "MEMBERSHIP_NOT_FOUND" ? null : (query.data ?? null);
  if (!data && query.error)
    return (
      <MascotNotice
        variant="error"
        density="compact"
        title={errorText(query.error.code)}
        action={
          <Button
            variant="outline"
            className="min-h-11"
            onClick={() => void query.refetch()}
          >
            {t("retry")}
          </Button>
        }
      />
    );
  if (!data)
    return (
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[16rem_minmax(0,1fr)]">
        <Skeleton className="h-12 rounded-xl lg:h-80" />
        <Skeleton className="h-80 rounded-xl" />
      </div>
    );

  const requested = params.get("buoi") ?? OVERVIEW;
  const index = data.lessons.findIndex((lesson) => lesson.id === requested);
  const lesson = index >= 0 ? data.lessons[index]! : null;
  const select = (id: string) =>
    navigate(memberProgramHref(id || undefined), { replace: true });
  const prev = index > 0 ? data.lessons[index - 1]! : null;
  const next = index >= 0 ? (data.lessons[index + 1] ?? null) : null;
  const time = (iso: string, timezone: string) =>
    format.dateTime(new Date(iso), {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: timezone,
    });

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[16rem_minmax(0,1fr)]">
      <ProgramNav
        items={data.lessons.map((item) => ({
          id: item.id,
          code: item.code,
          title: item.plan?.title || item.title,
          startsAt: item.startsAt,
          timezone: item.timezone,
          filled: Boolean(item.plan),
        }))}
        selected={lesson ? lesson.id : OVERVIEW}
        onSelect={select}
        overviewHint={t("m04ProgramStudentOverviewHint")}
      />
      <div className="grid min-w-0 content-start gap-4">
        {!lesson ? (
          <>
            <section className={cn(card, "grid gap-2 p-4")}>
              <h2 className="flex items-center gap-2 text-base font-semibold">
                <BookMarked
                  aria-hidden
                  className="size-4 text-muted-foreground"
                />
                {t("m04ProgramSyllabus")}
              </h2>
              {data.overview.trim() ? (
                <p className="text-sm break-words whitespace-pre-line">
                  {data.overview}
                </p>
              ) : (
                <p className="text-sm text-muted-foreground">
                  {t("m04ProgramStudentNoSyllabus")}
                </p>
              )}
            </section>
            <section className="grid gap-3">
              <h2 className="flex items-center gap-2 text-base font-semibold">
                <Paperclip
                  aria-hidden
                  className="size-4 text-muted-foreground"
                />
                {t("m04ProgramClassMaterials")}
              </h2>
              <MemberDocumentsList
                membershipId={membershipId}
                showClassFilter={false}
                fixedScope=""
              />
            </section>
          </>
        ) : (
          <>
            <header className={cn(card, "p-3 sm:p-4")}>
              <p className="font-mono text-xs text-muted-foreground">
                {lesson.code}
              </p>
              <h2 className="mt-0.5 text-lg leading-snug font-semibold break-words">
                {lesson.plan?.title ||
                  lesson.title ||
                  t("m04ProgramLessonCode", { code: lesson.code })}
              </h2>
              <p className="text-sm text-muted-foreground first-letter:uppercase">
                {format.dateTime(new Date(lesson.startsAt), {
                  weekday: "long",
                  day: "numeric",
                  month: "numeric",
                  year: "numeric",
                  timeZone: lesson.timezone,
                })}{" "}
                · {time(lesson.startsAt, lesson.timezone)}–
                {time(lesson.endsAt, lesson.timezone)}
              </p>
            </header>
            {lesson.plan ? (
              <PlanView plan={lesson.plan} />
            ) : (
              <MascotNotice
                variant="empty"
                density="compact"
                title={t("m04ProgramStudentNoPlan")}
                description={t("m04ProgramStudentNoPlanHint")}
              />
            )}
            <MemberLessonAssignments
              items={lesson.assignments}
              timeZone={lesson.timezone}
            />
            <section className="grid gap-3 pb-20 lg:pb-0">
              <h3 className="flex items-center gap-2 text-base font-semibold">
                <Paperclip
                  aria-hidden
                  className="size-4 text-muted-foreground"
                />
                {t("m04ProgramLessonMaterials")}
              </h3>
              <MemberDocumentsList
                membershipId={membershipId}
                showClassFilter={false}
                fixedScope={lesson.id}
              />
            </section>
            {/* Màn hẹp: thanh nổi buổi trước/sau, đặt trên menu đáy của cổng. */}
            <div className="pointer-events-none fixed inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-30 flex justify-center px-3 md:bottom-4 md:justify-end md:px-6 lg:hidden">
              <div className="pointer-events-auto flex items-center gap-1 rounded-full border bg-background/95 p-1 shadow-lg backdrop-blur">
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-11 rounded-full"
                  aria-label={t("m04ProgramPrevLesson")}
                  disabled={!prev}
                  onClick={() => prev && select(prev.id)}
                >
                  <ChevronLeft />
                </Button>
                <span className="min-w-24 px-1 text-center text-sm font-medium">
                  {t("m04ProgramLessonPosition", {
                    index: index + 1,
                    total: data.lessons.length,
                  })}
                </span>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-11 rounded-full"
                  aria-label={t("m04ProgramNextLesson")}
                  disabled={!next}
                  onClick={() => next && select(next.id)}
                >
                  <ChevronRight />
                </Button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
