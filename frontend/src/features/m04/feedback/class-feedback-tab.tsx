"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  Send,
} from "lucide-react";
import { useTranslations } from "next-intl";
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
import { toast } from "@qllh/ui/components/sonner";
import { cn } from "@qllh/ui/lib/utils";
import { apiRequest, useErrorText } from "@/lib/api-client";
import { LessonHomeworkPanel } from "@/features/m05/grading/lesson-homework-panel";
import { useApiQuery } from "@/lib/api-query";
import { EmptyState } from "@/features/portals/shared/data-panel";
import { useQueryNavigate } from "@/features/portals/shared/query-link";
import { MascotLoader, MascotNotice } from "@/features/mascot";
import { useLiveRefresh } from "@/features/realtime/use-live-refresh";
import type { ClassTabProps } from "@/features/m03/shared/coming";
import {
  columnSummary,
  effectiveMark,
  type GridLesson,
  type GridMatrix,
} from "@/features/m03/attendance/grid/grid-logic";
import { MARK_STYLE, MARKS, type Mark } from "@/features/m03/attendance/status";
import { AttendanceConflicts } from "@/features/m03/attendance/attendance-conflicts";
import { useAttendanceEditing } from "@/features/m03/attendance/grid/use-attendance-editing";
import { attendanceHref } from "@/features/m03/attendance/links";
import {
  FeedbackPreview,
  LessonOverview,
  RecentFeedbackList,
} from "./feedback-panels";
import { programHref } from "../program/links";
import { feedbackHref } from "./links";
import { LessonPicker } from "./lesson-picker";
import { FeedbackStateBadge, STATE_DOT } from "./rating";
import { StudentFeedbackEditor } from "./student-feedback-editor";
import { BlobAvatar } from "@/components/blob-avatar";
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
  const editing = useAttendanceEditing(reloadMatrixCb, matrix.lessons);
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
  /**
   * Điểm danh SẼ được lưu cùng lúc gửi (buổi chưa lưu): đếm theo trạng thái
   * đang hiệu lực của mỗi ô (đã đổi → nháp, chưa đổi → mặc định) để hộp xác
   * nhận nói rõ giáo viên đang xác nhận điều gì.
   */
  const attendanceToSave = (() => {
    const counts = new Map<Mark, number>();
    if (!attendanceUnsaved || lessonIndex < 0) return counts;
    for (const row of matrix.rows) {
      const cell = row.cells[lessonIndex];
      if (!cell?.eligible || cell.status) continue;
      const { mark } = effectiveMark(cell, draft[row.membershipId]);
      counts.set(mark, (counts.get(mark) ?? 0) + 1);
    }
    return counts;
  })();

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
          classStatus: matrix.classroom.status,
        });
        if (!ok) return;
      }
      const result = await apiRequest<{ sent: number; updated: number }>(
        `/api/m04/lessons/${encodeURIComponent(lesson.id)}/feedback/send`,
        { body: ids ? { membershipIds: ids } : { all: true } },
      );
      if (!result.ok) {
        // Hai bước riêng: điểm danh có thể đã lưu dù nhận xét chưa gửi được —
        // nói rõ để giáo viên không lưu lại lần nữa mà chỉ cần gửi lại.
        toast.error(errorText(result.code), {
          description: attendanceUnsaved
            ? t("m04FbSendFailedAttendanceSaved")
            : undefined,
        });
        if (attendanceUnsaved) await reloadMatrix();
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

      <AttendanceConflicts
        editing={editing}
        lessons={matrix.lessons}
        rows={matrix.rows}
        readOnly={readOnly}
      />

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
                onRetry={() => drafts.retry(selected)}
                onResolve={(choice) => drafts.resolve(selected, choice)}
                onSend={() =>
                  setConfirm({ ids: [selected.membershipId], count: 1 })
                }
              />
            ) : (
              <LessonOverview
                homework={
                  <LessonHomeworkPanel
                    lessonId={lesson.id}
                    membershipId={null}
                  />
                }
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
                            { classStatus: matrix.classroom.status },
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
              <LessonHomeworkPanel
                lessonId={data.lesson.id}
                membershipId={selected.membershipId}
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
                <span className="block space-y-1.5 rounded-lg bg-amber-500/10 px-3 py-2 text-amber-900 dark:text-amber-200">
                  <span className="block">{t("m04FbConfirmAttendance")}</span>
                  {attendanceToSave.size ? (
                    <span className="flex flex-wrap gap-1.5">
                      {MARKS.filter((mark) => attendanceToSave.get(mark)).map(
                        (mark) => (
                          <span
                            key={mark}
                            className={cn(
                              "inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium",
                              MARK_STYLE[mark].color,
                            )}
                          >
                            {t(MARK_STYLE[mark].key)} ·{" "}
                            {attendanceToSave.get(mark)}
                          </span>
                        ),
                      )}
                    </span>
                  ) : null}
                  <Link
                    href={attendanceHref(classId, lesson.id)}
                    className="inline-block text-xs font-medium underline underline-offset-2"
                  >
                    {t("m04FbConfirmReviewAttendance")}
                  </Link>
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
              {attendanceUnsaved
                ? t("m04FbConfirmSaveAndSend")
                : t("m04FbConfirmSend")}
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
              <span className="relative grid size-8 place-items-center">
                <BlobAvatar seed={student.studentName} className="size-8" />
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
                  <BlobAvatar
                    seed={student.studentName}
                    className="size-8 shrink-0"
                  />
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
