"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  Send,
} from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import {
  feedbackSendable,
  feedbackState,
  type FeedbackState,
} from "@qllh/domain/client";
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
import { Button, buttonVariants } from "@qllh/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@qllh/ui/components/dropdown-menu";
import { toast } from "@qllh/ui/components/sonner";
import { cn } from "@qllh/ui/lib/utils";
import { apiRequest, useErrorText } from "@/lib/api-client";
import { useApiQuery } from "@/lib/api-query";
import { EmptyState } from "@/features/portals/shared/data-panel";
import { useQueryNavigate } from "@/features/portals/shared/query-link";
import { MascotLoader, MascotNotice } from "@/features/mascot";
import { useLiveRefresh } from "@/features/realtime/use-live-refresh";
import type { ClassTabProps } from "@/features/m03/shared/coming";
import {
  columnSummary,
  type GridLesson,
  type GridMatrix,
} from "@/features/m03/attendance/grid/grid-logic";
import { useAttendanceEditing } from "@/features/m03/attendance/grid/use-attendance-editing";
import { attendanceHref } from "@/features/m03/attendance/links";
import {
  FeedbackPreview,
  LessonOverview,
  RecentFeedbackList,
} from "./feedback-panels";
import { programHref } from "../program/links";
import { feedbackHref } from "./links";
import { FeedbackStateBadge, STATE_DOT } from "./rating";
import { initials, StudentFeedbackEditor } from "./student-feedback-editor";
import type { ClassFeedbackSummary, FeedbackBoard } from "./types";
import { useFeedbackDrafts } from "./use-feedback-drafts";

/** Buổi mặc định: buổi gần nhất đã bắt đầu (không hủy). */
function defaultLesson(lessons: readonly GridLesson[]) {
  for (let i = lessons.length - 1; i >= 0; i--)
    if (lessons[i]!.state === "open") return lessons[i]!;
  return null;
}

/**
 * Tab Nhận xét của lớp — nơi DUY NHẤT để nhận xét (ADR 0013, luồng chuẩn).
 * URL: `?tab=nhan-xet&buoi=<lessonId>&hv=<membershipId>`.
 */
export function ClassFeedbackTab({ classId, readOnly }: ClassTabProps) {
  const t = useTranslations();
  const errorText = useErrorText();
  const params = useSearchParams();
  const matrix = useApiQuery<GridMatrix>(
    `/api/m03/classes/${classId}/attendance/matrix`,
  );
  const data = matrix.data ?? null;
  if (!data && matrix.error)
    return (
      <MascotNotice
        variant="error"
        title={t("m04FbError")}
        description={errorText(matrix.error.code)}
        action={
          <Button onClick={() => void matrix.refetch()}>
            {t("m04FbRetry")}
          </Button>
        }
      />
    );
  if (!data) return <MascotLoader active layout="page" />;
  const requested = params.get("buoi");
  const lesson =
    data.lessons.find((item) => item.id === requested) ??
    defaultLesson(data.lessons);
  if (!lesson)
    return (
      <div className="space-y-4">
        <EmptyState
          mascot="empty"
          title={t("m04FbNoLessons")}
          description={t("m04FbNoLessonsHint")}
        />
        <div className="flex justify-center">
          <Link
            href={`/giaovien/lop-hoc/${encodeURIComponent(classId)}?tab=lich-hoc`}
            className={buttonVariants({ variant: "outline", size: "lg" })}
          >
            <CalendarDays aria-hidden />
            {t("m04FbOpenSchedule")}
          </Link>
        </div>
      </div>
    );
  return (
    <LessonFeedback
      key={lesson.id}
      classId={classId}
      readOnly={readOnly}
      matrix={data}
      lesson={lesson}
      selectedId={params.get("hv")}
      reloadMatrix={matrix.refetch}
    />
  );
}

function LessonFeedback({
  classId,
  readOnly,
  matrix,
  lesson,
  selectedId,
  reloadMatrix,
}: {
  classId: string;
  readOnly: boolean;
  matrix: GridMatrix;
  lesson: GridLesson;
  selectedId: string | null;
  reloadMatrix: () => unknown;
}) {
  const t = useTranslations();
  const errorText = useErrorText();
  const navigate = useQueryNavigate();
  const board = useApiQuery<FeedbackBoard>(
    `/api/m04/lessons/${encodeURIComponent(lesson.id)}/feedback`,
  );
  const summary = useApiQuery<ClassFeedbackSummary>(
    `/api/m04/classes/${encodeURIComponent(classId)}/feedback`,
  );
  const reloadBoard = board.refetch;
  const reloadSummary = summary.refetch;
  const reloadMatrixCb = useCallback(() => reloadMatrix(), [reloadMatrix]);
  const editing = useAttendanceEditing(reloadMatrixCb);
  const drafts = useFeedbackDrafts(lesson.id, reloadBoard);
  const reloadAll = useCallback(
    () => Promise.all([reloadMatrix(), reloadBoard(), reloadSummary()]),
    [reloadBoard, reloadMatrix, reloadSummary],
  );
  useLiveRefresh(["attendance", "absences"], reloadAll, {
    enabled: !editing.hasUnsynced && !drafts.hasUnsynced,
  });
  const [confirm, setConfirm] = useState<{
    ids: string[] | null;
    count: number;
  } | null>(null);
  const [sending, setSending] = useState(false);

  const lessonIndex = matrix.lessons.findIndex((item) => item.id === lesson.id);
  const rowsById = useMemo(
    () => new Map(matrix.rows.map((row) => [row.membershipId, row])),
    [matrix.rows],
  );

  const data = board.data ?? null;
  if (!data && board.error)
    return (
      <MascotNotice
        variant="error"
        title={t("m04FbError")}
        description={errorText(board.error.code)}
        action={
          <Button onClick={() => void reloadBoard()}>{t("m04FbRetry")}</Button>
        }
      />
    );

  const editable = Boolean(data?.lesson.open) && !readOnly;
  const students = data?.students ?? [];
  const states = new Map<string, FeedbackState>(
    students.map((student) => {
      const content = drafts.contentFor(student);
      return [
        student.membershipId,
        feedbackState(content, student.feedback.sent),
      ];
    }),
  );
  const sendableIds = students
    .filter((student) =>
      feedbackSendable(
        states.get(student.membershipId)!,
        drafts.contentFor(student).rating,
      ),
    )
    .map((student) => student.membershipId);
  const sentCount = students.filter((s) => s.feedback.sent).length;
  const index = students.findIndex((s) => s.membershipId === selectedId);
  const selected = index >= 0 ? students[index]! : null;
  const draft = editing.draftFor(lesson);
  const column = columnSummary(lesson, matrix.rows, lessonIndex, draft);
  const attendanceUnsaved = lesson.attendanceVersion === 0;

  const select = (membershipId: string | null) =>
    navigate(feedbackHref(classId, lesson.id, membershipId ?? undefined), {
      replace: true,
    });
  const step = (delta: number) => {
    if (!students.length) return;
    const next =
      index < 0
        ? delta > 0
          ? 0
          : students.length - 1
        : Math.min(students.length - 1, Math.max(0, index + delta));
    select(students[next]!.membershipId);
  };

  const send = async (ids: string[] | null) => {
    setSending(true);
    try {
      if (!(await drafts.flush())) return;
      if (attendanceUnsaved) {
        const ok = await editing.saveLesson(lesson, matrix.rows, lessonIndex, {
          silent: true,
        });
        if (!ok) return;
      }
      const result = await apiRequest<{ sent: number; updated: number }>(
        `/api/m04/lessons/${encodeURIComponent(lesson.id)}/feedback/send`,
        { body: ids ? { membershipIds: ids } : { all: true } },
      );
      if (!result.ok) {
        toast.error(errorText(result.code));
        return;
      }
      const count = result.data.sent + result.data.updated;
      if (count) toast.success(t("m04FbSentToast", { count }));
      await Promise.all([reloadBoard(), reloadSummary()]);
      drafts.reset();
    } finally {
      setSending(false);
      setConfirm(null);
    }
  };

  const sendAllButton = (
    <Button
      size="lg"
      disabled={!editable || !sendableIds.length || sending}
      onClick={() => setConfirm({ ids: null, count: sendableIds.length })}
      title={sendableIds.length ? undefined : t("m04FbSendNone")}
    >
      <Send aria-hidden />
      {t("m04FbSendAll", { count: sendableIds.length })}
    </Button>
  );

  return (
    <div className="space-y-4">
      {/* Màn hẹp: chọn buổi một hàng, tiến độ gửi một hàng mảnh bên dưới. */}
      <header className="flex flex-col gap-2 rounded-xl border bg-card p-2 shadow-xs sm:p-3 lg:flex-row lg:items-center lg:gap-3">
        <LessonPicker
          classId={classId}
          matrix={matrix}
          lesson={lesson}
          summary={summary.data ?? null}
        />
        {data ? (
          <div className="flex items-center gap-3 px-2 pb-1 lg:ml-auto lg:p-0">
            <SentProgress sent={sentCount} total={students.length} />
            <div className="hidden lg:block">{sendAllButton}</div>
          </div>
        ) : null}
      </header>

      {data && !data.lesson.open ? (
        <Notice>{t("m04FbLessonClosed")}</Notice>
      ) : readOnly ? (
        <Notice>{t("m04FbReadOnly")}</Notice>
      ) : null}

      {!data ? (
        <MascotLoader active />
      ) : !students.length ? (
        <EmptyState mascot="empty" title={t("m04FbNoStudents")} />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[15rem_minmax(0,1fr)] xl:grid-cols-[15rem_minmax(0,1fr)_19rem]">
          <StudentNav
            students={students}
            states={states}
            selectedId={selected?.membershipId ?? null}
            onSelect={select}
            onStep={step}
          />

          {/* “Cả lớp” không có khung xem trước: chiếm luôn cột thứ ba. */}
          <div
            onBlur={drafts.onBlur}
            className={selected ? "min-w-0" : "min-w-0 xl:col-span-2"}
          >
            {selected ? (
              <StudentFeedbackEditor
                key={selected.membershipId}
                classId={classId}
                student={selected}
                content={drafts.contentFor(selected)}
                editable={editable}
                attendance={
                  lessonIndex >= 0 && rowsById.get(selected.membershipId)
                    ? {
                        lesson,
                        cell: rowsById.get(selected.membershipId)!.cells[
                          lessonIndex
                        ]!,
                        editing,
                      }
                    : null
                }
                onChange={(patch) => drafts.update(selected, patch)}
                onSend={() =>
                  setConfirm({ ids: [selected.membershipId], count: 1 })
                }
              />
            ) : (
              <LessonOverview
                stats={{
                  eligible: students.length,
                  rated: students.filter((s) => drafts.contentFor(s).rating)
                    .length,
                  sent: sentCount,
                  sendable: sendableIds.length,
                }}
                distribution={data.stats.distribution}
                plan={data.lesson.plan}
                planHref={programHref(classId, lesson.id)}
                emailEnabled={data.emailEnabled}
                attendance={
                  lessonIndex >= 0
                    ? {
                        saved: column.saved,
                        eligible: column.eligible,
                        defaulted: column.defaulted,
                        canSave: editable && column.ready,
                        saving: editing.savingLessons.has(lesson.id),
                        href: attendanceHref(classId, lesson.id),
                        onSave: () =>
                          void editing.saveLesson(
                            lesson,
                            matrix.rows,
                            lessonIndex,
                          ),
                      }
                    : null
                }
                onStart={
                  editable
                    ? () =>
                        select(
                          (
                            students.find(
                              (s) => states.get(s.membershipId) !== "SENT",
                            ) ?? students[0]!
                          ).membershipId,
                        )
                    : null
                }
              />
            )}
          </div>

          {selected ? (
            <aside className="grid gap-4 self-start lg:col-start-2 xl:col-start-auto">
              <FeedbackPreview
                classLabel={data.lesson.className}
                lessonCode={data.lesson.code}
                content={drafts.contentFor(selected)}
                emailEnabled={data.emailEnabled}
              />
              <RecentFeedbackList items={selected.recent} />
            </aside>
          ) : null}
        </div>
      )}

      {data && students.length ? (
        <MobileBar
          index={index}
          total={students.length}
          onStep={step}
          onOverview={() => select(null)}
          sendButton={sendAllButton}
        />
      ) : null}

      <AlertDialog
        open={Boolean(confirm)}
        onOpenChange={(open) =>
          !open && !sending ? setConfirm(null) : undefined
        }
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t("m04FbConfirmTitle", { count: confirm?.count ?? 0 })}
            </AlertDialogTitle>
            <AlertDialogDescription className="space-y-2">
              <span className="block">
                {t("m04FbConfirmBody")}
                {data?.emailEnabled ? ` ${t("m04FbConfirmEmail")}` : ""}
              </span>
              {attendanceUnsaved ? (
                <span className="block rounded-lg bg-amber-500/10 px-3 py-2 text-amber-900 dark:text-amber-200">
                  {t("m04FbConfirmAttendance")}
                </span>
              ) : null}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={sending}>
              {t("m04FbCancel")}
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={sending}
              onClick={(event) => {
                event.preventDefault();
                void send(confirm?.ids ?? null);
              }}
            >
              {t("m04FbConfirmSend")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-900 dark:text-amber-200">
      {children}
    </p>
  );
}

function SentProgress({ sent, total }: { sent: number; total: number }) {
  const t = useTranslations();
  const ratio = total ? sent / total : 0;
  return (
    <div className="flex flex-1 items-center gap-2 lg:min-w-28 lg:flex-none lg:flex-col lg:items-stretch lg:gap-1">
      <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
        {t("m04FbSentProgress", { sent, total })}
      </span>
      <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted lg:flex-none">
        <span
          className="block h-full rounded-full bg-emerald-500 transition-[width]"
          style={{ width: `${ratio * 100}%` }}
        />
      </span>
    </div>
  );
}

/** ‹ Buổi ▾ › — chấm màu cho biết buổi đã gửi đủ / còn dở / chưa nhận xét. */
function LessonPicker({
  classId,
  matrix,
  lesson,
  summary,
}: {
  classId: string;
  matrix: GridMatrix;
  lesson: GridLesson;
  summary: ClassFeedbackSummary | null;
}) {
  const t = useTranslations();
  const format = useFormatter();
  const navigate = useQueryNavigate();
  const lessons = matrix.lessons;
  const position = lessons.findIndex((item) => item.id === lesson.id);
  const byLesson = new Map(summary?.lessons.map((row) => [row.lessonId, row]));
  const status = (item: GridLesson, i: number) => {
    if (item.state === "cancelled") return "cancelled" as const;
    if (item.state === "upcoming") return "upcoming" as const;
    const eligible = matrix.rows.filter((row) => row.cells[i]?.eligible).length;
    const row = byLesson.get(item.id);
    if (row && eligible && row.sent >= eligible && !row.sendable)
      return "done" as const;
    if (row && (row.rated || row.sent)) return "pending" as const;
    return "none" as const;
  };
  const DOT = {
    done: "bg-emerald-500",
    pending: "bg-amber-500",
    none: "border border-muted-foreground/50",
    upcoming: "bg-muted-foreground/20",
    cancelled: "bg-muted-foreground/20",
  } as const;
  const LABEL = {
    done: "m04FbDotDone",
    pending: "m04FbDotPending",
    none: "m04FbDotNone",
    upcoming: "m04FbDotUpcoming",
    cancelled: "m04FbDotCancelled",
  } as const;
  const date = (iso: string) =>
    format.dateTime(new Date(iso), {
      weekday: "short",
      day: "numeric",
      month: "numeric",
    });
  const go = (target: GridLesson | undefined) => {
    if (target && target.state === "open")
      navigate(feedbackHref(classId, target.id), { replace: true });
  };
  const openBefore = lessons
    .slice(0, position)
    .reverse()
    .find((item) => item.state === "open");
  const openAfter = lessons
    .slice(position + 1)
    .find((item) => item.state === "open");
  const current = status(lesson, position);
  return (
    <div className="flex min-w-0 items-center gap-1">
      <Button
        variant="ghost"
        size="icon-lg"
        aria-label={t("m04FbPrevLesson")}
        disabled={!openBefore}
        onClick={() => go(openBefore)}
      >
        <ChevronLeft aria-hidden />
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <button
              type="button"
              aria-label={t("m04FbLessonPicker")}
              className="flex min-h-11 min-w-0 items-center gap-2 rounded-lg px-2 text-left hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
            />
          }
        >
          <span
            aria-hidden
            className={cn("size-2.5 shrink-0 rounded-full", DOT[current])}
          />
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold">
              {lesson.code}
              {lesson.title ? ` · ${lesson.title}` : ""}
            </span>
            <span className="block text-xs text-muted-foreground">
              {date(lesson.startsAt)}
            </span>
          </span>
          <ChevronDown
            aria-hidden
            className="size-4 shrink-0 text-muted-foreground"
          />
        </DropdownMenuTrigger>
        <DropdownMenuContent className="max-h-80 w-72">
          {lessons
            .map((item, i) => ({ item, i, s: status(item, i) }))
            .reverse()
            .map(({ item, s }) => (
              <DropdownMenuItem
                key={item.id}
                disabled={item.state !== "open"}
                onClick={() => go(item)}
                className={cn(
                  "min-h-10 gap-2",
                  item.id === lesson.id && "bg-muted",
                )}
              >
                <span
                  aria-hidden
                  className={cn("size-2.5 shrink-0 rounded-full", DOT[s])}
                />
                <span className="w-12 shrink-0 font-medium">{item.code}</span>
                <span className="flex-1 truncate text-muted-foreground">
                  {date(item.startsAt)}
                </span>
                <span className="sr-only">{t(LABEL[s])}</span>
              </DropdownMenuItem>
            ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <Button
        variant="ghost"
        size="icon-lg"
        aria-label={t("m04FbNextLesson")}
        disabled={!openAfter}
        onClick={() => go(openAfter)}
      >
        <ChevronRight aria-hidden />
      </Button>
    </div>
  );
}

/**
 * Danh sách học viên. Máy tính: cột dọc (phím ↑/↓). Điện thoại/máy tính bảng:
 * dải chip cuộn ngang, chạm để chọn.
 */
function StudentNav({
  students,
  states,
  selectedId,
  onSelect,
  onStep,
}: {
  students: FeedbackBoard["students"];
  states: Map<string, FeedbackState>;
  selectedId: string | null;
  onSelect: (membershipId: string | null) => void;
  onStep: (delta: number) => void;
}) {
  const t = useTranslations();
  const chips = useRef<HTMLElement>(null);
  // Chọn bằng ‹ › ở thanh đáy: kéo chip đang chọn vào tầm nhìn, chỉ cuộn ngang
  // trong dải chip (scrollIntoView sẽ cuộn cả trang).
  useEffect(() => {
    const nav = chips.current;
    const chip = nav?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!nav || !chip || !nav.clientWidth) return;
    const left = chip.offsetLeft; // nav là `relative` nên offsetLeft tính theo nav
    if (
      left < nav.scrollLeft ||
      left + chip.offsetWidth > nav.scrollLeft + nav.clientWidth
    )
      nav.scrollTo({ left: Math.max(0, left - 16), behavior: "smooth" });
  }, [selectedId]);
  const item = (active: boolean) =>
    cn(
      "flex items-center gap-2.5 rounded-lg text-left transition-colors focus-visible:outline-2 focus-visible:outline-ring",
      active ? "bg-primary/10 text-foreground" : "hover:bg-muted",
    );
  return (
    <>
      {/* Điện thoại / máy tính bảng */}
      <nav
        ref={chips}
        aria-label={t("m04FbStudents")}
        className="relative -mx-1 flex snap-x gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none] lg:hidden [&::-webkit-scrollbar]:hidden"
      >
        <button
          type="button"
          aria-current={selectedId === null ? "true" : undefined}
          onClick={() => onSelect(null)}
          className={cn(
            "inline-flex min-h-11 shrink-0 snap-start items-center gap-1.5 rounded-full border px-3 text-sm font-medium",
            selectedId === null
              ? "border-primary bg-primary/10 text-primary"
              : "bg-card",
          )}
        >
          <LayoutGrid aria-hidden className="size-4" />
          {t("m04FbWholeClass")}
        </button>
        {students.map((student) => {
          const active = student.membershipId === selectedId;
          const state = states.get(student.membershipId)!;
          return (
            <button
              key={student.membershipId}
              type="button"
              aria-current={active ? "true" : undefined}
              onClick={() => onSelect(student.membershipId)}
              className={cn(
                "inline-flex min-h-11 shrink-0 snap-start items-center gap-2 rounded-full border pr-3 pl-1.5 text-sm",
                active ? "border-primary bg-primary/10" : "bg-card",
              )}
            >
              <span className="relative grid size-8 place-items-center rounded-full bg-muted text-xs font-semibold">
                {initials(student.studentName)}
                <span
                  aria-hidden
                  className={cn(
                    "absolute -right-0.5 -bottom-0.5 size-3 rounded-full ring-2 ring-card",
                    STATE_DOT[state],
                  )}
                />
              </span>
              <span className="max-w-32 truncate">{student.studentName}</span>
              <span className="sr-only">{t(`m04FbState_${state}`)}</span>
            </button>
          );
        })}
      </nav>

      {/* Máy tính */}
      <nav
        aria-label={t("m04FbStudents")}
        className="hidden self-start rounded-xl border bg-card p-2 shadow-xs lg:sticky lg:top-4 lg:block"
        onKeyDown={(event) => {
          if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
          event.preventDefault();
          onStep(event.key === "ArrowDown" ? 1 : -1);
          requestAnimationFrame(() =>
            (
              event.currentTarget.querySelector(
                '[aria-current="true"]',
              ) as HTMLElement | null
            )?.focus(),
          );
        }}
      >
        <button
          type="button"
          aria-current={selectedId === null ? "true" : undefined}
          onClick={() => onSelect(null)}
          className={cn(item(selectedId === null), "mb-1 w-full px-2 py-2")}
        >
          <span className="grid size-8 place-items-center rounded-full bg-primary/10 text-primary">
            <LayoutGrid aria-hidden className="size-4" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-medium">
              {t("m04FbWholeClass")}
            </span>
            <span className="block text-xs text-muted-foreground">
              {t("m04FbWholeClassHint")}
            </span>
          </span>
        </button>
        <p className="px-2 pt-2 pb-1 text-xs font-medium text-muted-foreground">
          {t("m04FbStudents")} · {students.length}
        </p>
        <ul className="max-h-[calc(100vh-16rem)] space-y-0.5 overflow-y-auto">
          {students.map((student) => {
            const active = student.membershipId === selectedId;
            return (
              <li key={student.membershipId}>
                <button
                  type="button"
                  aria-current={active ? "true" : undefined}
                  onClick={() => onSelect(student.membershipId)}
                  className={cn(item(active), "w-full px-2 py-1.5")}
                >
                  <span className="grid size-8 shrink-0 place-items-center rounded-full bg-muted text-xs font-semibold">
                    {initials(student.studentName)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm">
                      {student.studentName}
                    </span>
                    <FeedbackStateBadge
                      state={states.get(student.membershipId)!}
                    />
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        <p className="border-t px-2 pt-2 text-[0.7rem] text-muted-foreground">
          {t("m04FbKeysHint")}
        </p>
      </nav>
    </>
  );
}

/** Thanh dính đáy trên điện thoại/máy tính bảng: đổi học viên + gửi. */
function MobileBar({
  index,
  total,
  onStep,
  onOverview,
  sendButton,
}: {
  index: number;
  total: number;
  onStep: (delta: number) => void;
  onOverview: () => void;
  sendButton: React.ReactNode;
}) {
  const t = useTranslations();
  return (
    <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-20 flex items-center gap-2 rounded-xl border bg-popover/95 p-2 shadow-lg backdrop-blur supports-backdrop-filter:bg-popover/80 md:bottom-4 lg:hidden">
      <Button
        variant="outline"
        size="icon-lg"
        aria-label={t("m04FbPrevStudent")}
        disabled={index === 0}
        onClick={() => onStep(-1)}
      >
        <ChevronLeft aria-hidden />
      </Button>
      <button
        type="button"
        onClick={onOverview}
        className="min-w-0 flex-1 truncate text-center text-sm text-muted-foreground"
      >
        {index >= 0
          ? t("m04FbStudentNav", { index: index + 1, total })
          : t("m04FbWholeClass")}
      </button>
      <Button
        variant="outline"
        size="icon-lg"
        aria-label={t("m04FbNextStudent")}
        disabled={index === total - 1}
        onClick={() => onStep(1)}
      >
        <ChevronRight aria-hidden />
      </Button>
      {sendButton}
    </div>
  );
}
