"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Flame,
  Keyboard,
  MoreHorizontal,
  TriangleAlert,
} from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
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
import { classAllows } from "@qllh/domain/client";
import { Button } from "@qllh/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@qllh/ui/components/dropdown-menu";
import { Popover, PopoverContent } from "@qllh/ui/components/popover";
import { toast } from "@qllh/ui/components/sonner";
import { cn } from "@qllh/ui/lib/utils";
import { BlobAvatar } from "@/components/blob-avatar";
import { useErrorText } from "@/lib/api-client";
import { useApiQuery } from "@/lib/api-query";
import { EmptyState } from "@/features/portals/shared/data-panel";
import { MascotLoader, MascotNotice } from "@/features/mascot";
import { useLiveRefresh } from "@/features/realtime/use-live-refresh";
import type { ClassTabProps } from "../shared/coming";
import { AttendanceCellEditor } from "./grid/attendance-cell-editor";
import { AttendanceConflicts } from "./attendance-conflicts";
import {
  WINDOW_SIZE,
  cellEditable,
  columnSummary,
  defaultWindowStart,
  effectiveMark,
  markForKey,
  moveFocus,
  suggestedMark,
  MARK_TO_KEY,
  type Entry,
  type GridCell,
  type GridLesson,
  type GridReportMatrix,
} from "./grid/grid-logic";
import { useAttendanceEditing } from "./grid/use-attendance-editing";
import { LessonAttendanceScreen } from "./lesson-attendance-screen";
import { attendanceHref } from "./links";
import { MARKS, MARK_STYLE, type Mark } from "./status";
import { AbsenceReviewPanel } from "./teacher-absences";

type Filter = "all" | "pending" | "done";
type Editor = {
  lessonIndex: number;
  rowIndex: number;
  preset: Mark | null;
  anchor: HTMLElement;
};

/**
 * Tab Điểm danh của lớp — nơi DUY NHẤT để điểm danh (ADR 0013, luồng chuẩn).
 * - Chế độ "Bảng" (mặc định): học viên × buổi, nhập trực tiếp bằng chuột/phím.
 * - Chế độ "Buổi" (`?buoi=<lessonId>`): chi tiết một buổi.
 * Hai chế độ cùng dữ liệu, cùng 4 API của M03; quy tắc nằm ở service.
 */
export function ClassAttendanceTab({ classId, readOnly }: ClassTabProps) {
  const t = useTranslations();
  const lessonId = useSearchParams().get("buoi");
  if (lessonId)
    return (
      <LessonAttendanceScreen
        key={lessonId}
        lessonId={lessonId}
        backHref={attendanceHref(classId)}
        backLabel={t("m03GridBackToTable")}
      />
    );
  return <AttendanceTable classId={classId} readOnly={readOnly} />;
}

function AttendanceTable({ classId, readOnly }: ClassTabProps) {
  const t = useTranslations();
  const errorText = useErrorText();
  const matrix = useApiQuery<GridReportMatrix>(
    `/api/m03/classes/${classId}/attendance/matrix`,
  );
  const { refetch } = matrix;
  const reload = useCallback(() => refetch(), [refetch]);
  const editing = useAttendanceEditing(reload, matrix.data?.lessons);
  // Không tự tải lại khi còn dấu nháp chưa gửi lên server (tránh ghi đè).
  useLiveRefresh(["attendance", "absences"], reload, {
    enabled: !editing.hasUnsynced,
  });
  const data = matrix.data ?? null;
  if (!data && matrix.error)
    return (
      <MascotNotice
        variant="error"
        title={t("m03AttendanceError")}
        description={errorText(matrix.error.code)}
        action={
          <Button onClick={() => void reload()}>
            {t("m03AttendanceRetry")}
          </Button>
        }
      />
    );
  if (!data) return <MascotLoader active layout="page" />;
  if (!data.lessons.length)
    return (
      <EmptyState
        mascot="empty"
        title={t("m03AttendanceNoData")}
        description={t("m03AttendanceNoDataHint")}
      />
    );
  if (!data.rows.length)
    return <EmptyState mascot="empty" title={t("m03GridNoStudents")} />;
  return (
    <Grid
      classId={classId}
      data={data}
      readOnly={readOnly || !classAllows("attendance", data.classroom.status)}
      editing={editing}
      onReload={reload}
    />
  );
}

function Grid({
  classId,
  data,
  readOnly,
  editing,
  onReload,
}: {
  classId: string;
  data: GridReportMatrix;
  readOnly: boolean;
  editing: ReturnType<typeof useAttendanceEditing>;
  onReload: () => unknown;
}) {
  const t = useTranslations();
  const format = useFormatter();
  const [filter, setFilter] = useState<Filter>("all");
  const [legend, setLegend] = useState(false);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [savingAll, setSavingAll] = useState(false);
  const hover = useRef<{ row: number; col: number } | null>(null);
  const tableRef = useRef<HTMLTableElement>(null);
  const { lessons, rows } = data;
  const today = new Date(data.now).toDateString();

  const summaries = useMemo(
    () =>
      lessons.map((lesson, index) =>
        columnSummary(lesson, rows, index, editing.draftFor(lesson)),
      ),
    [lessons, rows, editing],
  );
  const filtered = useMemo(
    () =>
      lessons
        .map((lesson, index) => ({ lesson, index }))
        .filter(({ lesson, index }) => {
          if (filter === "all") return true;
          const s = summaries[index]!;
          if (lesson.state !== "open") return false;
          return filter === "pending"
            ? s.saved < s.eligible
            : s.eligible > 0 && s.saved === s.eligible;
        }),
    [lessons, summaries, filter],
  );
  const [start, setStart] = useState(() =>
    defaultWindowStart(filtered.map((f) => f.lesson)),
  );
  const maxStart = Math.max(0, filtered.length - WINDOW_SIZE);
  const from = Math.min(start, maxStart);
  const visible = filtered.slice(from, from + WINDOW_SIZE);
  const ready = lessons
    .map((lesson, index) => ({ lesson, index }))
    .filter(
      ({ index }) => summaries[index]!.ready && summaries[index]!.drafted > 0,
    );
  const unsavedLessons = summaries.filter((s) => s.ready).length;
  const pendingAbsences = lessons.reduce((n, l) => n + l.pendingAbsences, 0);

  const changeFilter = (next: Filter) => {
    setFilter(next);
    const list = lessons.filter((lesson, index) => {
      if (next === "all") return true;
      const s = summaries[index]!;
      return (
        lesson.state === "open" &&
        (next === "pending" ? s.saved < s.eligible : s.saved === s.eligible)
      );
    });
    setStart(defaultWindowStart(list));
  };

  /** Áp một phím/lựa chọn vào ô (rowIndex, lessonIndex gốc). */
  const apply = useCallback(
    (
      rowIndex: number,
      lessonIndex: number,
      mark: Mark | null,
      anchor: HTMLElement | null,
    ) => {
      const lesson = lessons[lessonIndex]!;
      const row = rows[rowIndex]!;
      const cell = row.cells[lessonIndex]!;
      if (readOnly || !cellEditable(lesson, cell)) return;
      if (cell.status) {
        // Ô đã lưu: sửa phải có lý do → mở popover với trạng thái mới.
        if (mark === null) toast.info(t("m03GridSpaceSaved"));
        else if (mark !== cell.status && anchor)
          setEditor({ lessonIndex, rowIndex, preset: mark, anchor });
        return;
      }
      const draft = editing.draftFor(lesson)[row.membershipId];
      // Space hoặc chọn đúng mặc định → bỏ nháp, ô quay về mặc định.
      const backToDefault =
        mark === null ||
        (mark === suggestedMark(cell) &&
          !draft?.studentNote &&
          draft?.lateMinutes == null);
      editing.setMark(
        lesson,
        row.membershipId,
        !backToDefault && mark
          ? {
              membershipId: row.membershipId,
              status: mark,
              lateMinutes:
                mark === "LATE" ? (draft?.lateMinutes ?? null) : null,
              earlyLeaveMinutes: draft?.earlyLeaveMinutes ?? null,
              studentNote: draft?.studentNote ?? null,
            }
          : null,
      );
    },
    [lessons, rows, readOnly, editing, t],
  );

  const cellElement = (row: number, col: number) =>
    tableRef.current?.querySelector<HTMLElement>(
      `[data-cell="${row}-${col}"]`,
    ) ?? null;

  const onCellKey = (
    event: React.KeyboardEvent<HTMLElement>,
    row: number,
    col: number,
  ) => {
    const lessonIndex = visible[col]!.index;
    const moved = moveFocus(
      { row, col },
      event.key,
      rows.length,
      visible.length,
    );
    if (moved) {
      event.preventDefault();
      cellElement(moved.row, moved.col)?.focus();
      return;
    }
    if (event.key === " ") {
      event.preventDefault();
      apply(row, lessonIndex, null, event.currentTarget);
      return;
    }
    const mark = markForKey(event.key);
    if (mark && !event.metaKey && !event.ctrlKey && !event.altKey) {
      event.preventDefault();
      apply(row, lessonIndex, mark, event.currentTarget);
    }
  };

  // Trỏ chuột vào ô rồi nhấn phím (không cần bấm chọn ô trước), như bảng mẫu.
  useEffect(() => {
    if (readOnly) return;
    const onKey = (event: KeyboardEvent) => {
      const at = hover.current;
      if (!at || editor || event.metaKey || event.ctrlKey || event.altKey)
        return;
      const target = event.target as HTMLElement | null;
      if (
        target?.closest(
          "input, textarea, select, [contenteditable], [data-cell]",
        )
      )
        return;
      const col = visible[at.col];
      if (!col) return;
      const mark = event.key === " " ? null : markForKey(event.key);
      if (event.key !== " " && !mark) return;
      event.preventDefault();
      apply(at.row, col.index, mark, cellElement(at.row, at.col));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [apply, editor, readOnly, visible]);

  async function saveAll() {
    setSavingAll(true);
    let saved = 0;
    for (const { lesson, index } of ready)
      if (
        await editing.saveLesson(lesson, rows, index, {
          silent: true,
          classStatus: data.classroom.status,
        })
      )
        saved++;
    setSavingAll(false);
    setConfirm(false);
    if (saved)
      toast.success(
        t("m03GridSavedToast", {
          code: ready
            .slice(0, saved)
            .map((r) => r.lesson.code)
            .join(", "),
        }),
      );
  }

  const rate = (n: number | null) =>
    n === null
      ? t("m03AttendanceNoRate")
      : `${format.number(n, { maximumFractionDigits: 1 })}%`;
  const dateLabel = (iso: string) =>
    format.dateTime(new Date(iso), {
      weekday: "short",
      day: "numeric",
      month: "numeric",
    });
  const editorState = editor
    ? {
        lesson: lessons[editor.lessonIndex]!,
        row: rows[editor.rowIndex]!,
        cell: rows[editor.rowIndex]!.cells[editor.lessonIndex]!,
      }
    : null;

  return (
    // Vùng có tên để trình đọc màn hình (và E2E) nhận ra ma trận ở cả bảng
    // (màn rộng) lẫn danh sách buổi (điện thoại).
    <section aria-label={t("m03AttendanceMatrix")} className="space-y-4">
      {readOnly && (
        <p className="rounded-xl border bg-muted/40 px-4 py-3 text-sm text-muted-foreground">
          {t("m03GridReadOnly")}
        </p>
      )}
      {/* Thanh công cụ */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="hidden items-center rounded-xl border bg-card p-0.5 md:flex">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t("m03GridPrev")}
            disabled={from === 0}
            onClick={() => setStart(Math.max(0, from - WINDOW_SIZE))}
          >
            <ChevronLeft aria-hidden />
          </Button>
          <span className="px-2 text-sm font-medium tabular-nums">
            {t("m03GridWindow", {
              from: filtered.length ? from + 1 : 0,
              to: from + visible.length,
              total: filtered.length,
            })}
          </span>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t("m03GridNext")}
            disabled={from >= maxStart}
            onClick={() => setStart(Math.min(maxStart, from + WINDOW_SIZE))}
          >
            <ChevronRight aria-hidden />
          </Button>
        </div>
        <div className="flex rounded-xl border bg-card p-0.5" role="group">
          {(["all", "pending", "done"] as const).map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={filter === value}
              onClick={() => changeFilter(value)}
              className={cn(
                "rounded-lg px-3 py-1.5 text-sm transition-colors",
                filter === value
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              {t(
                value === "all"
                  ? "m03AttendanceFilterAll"
                  : value === "pending"
                    ? "m03AttendanceFilterPending"
                    : "m03AttendanceFilterDone",
              )}
            </button>
          ))}
        </div>
        <div className="ml-auto flex items-center gap-1">
          {pendingAbsences > 0 && (
            <a
              href="#don-bao-vang"
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm text-amber-700 hover:bg-amber-500/10 dark:text-amber-300"
            >
              <span className="size-2 rounded-full bg-amber-500" />
              {t("m03GridAbsencesLink", { count: pendingAbsences })}
            </a>
          )}
          <Button
            variant="ghost"
            size="sm"
            className="hidden md:inline-flex"
            aria-expanded={legend}
            onClick={() => setLegend((v) => !v)}
          >
            <Keyboard aria-hidden />
            {t("m03GridLegend")}
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger
              aria-label={t("m03GridMore")}
              render={<Button variant="ghost" size="icon-sm" />}
            >
              <MoreHorizontal aria-hidden />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuItem
                render={
                  <a
                    href={`/api/m03/classes/${classId}/attendance/export.csv`}
                  />
                }
              >
                <Download aria-hidden />
                {t("m03AttendanceExport")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <AttendanceConflicts
        editing={editing}
        lessons={lessons}
        rows={rows}
        readOnly={readOnly}
      />

      {/* Số liệu gọn */}
      <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground">
        <span>
          {t("m03AttendanceRate")}:{" "}
          <b className="text-foreground">{rate(data.rate)}</b>
        </span>
        <span>
          {t("m03AttendancePresent")}:{" "}
          <b className="text-foreground">
            {data.counts.present + data.counts.late}
          </b>
        </span>
        <span>
          {t("m03AttendanceAbsences")}:{" "}
          <b className="text-foreground">
            {data.counts.excused + data.counts.unexcused}
          </b>
        </span>
        <span>
          {t("m03GridUnsavedLessons")}:{" "}
          <b className="text-foreground">{unsavedLessons}</b>
        </span>
      </div>

      {legend && <Legend />}

      {/* Bảng (màn rộng) */}
      {!visible.length ? (
        <EmptyState mascot="thinking" title={t("m03AttendanceNoResult")} />
      ) : (
        <div className="hidden overflow-x-auto rounded-2xl border bg-card md:block">
          <table ref={tableRef} className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b bg-muted/40">
                <th
                  scope="col"
                  className="sticky left-0 z-20 min-w-52 bg-muted p-3 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground"
                >
                  {t("m03GridStudentCol")}
                </th>
                {visible.map(({ lesson }) => (
                  <ColumnHeader
                    key={lesson.id}
                    lesson={lesson}
                    today={new Date(lesson.startsAt).toDateString() === today}
                    href={attendanceHref(classId, lesson.id)}
                    label={dateLabel(lesson.startsAt)}
                  />
                ))}
                <th
                  scope="col"
                  className="min-w-24 p-3 text-right text-xs font-semibold text-muted-foreground"
                >
                  {t("m03AttendanceRate")}
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rowIndex) => (
                <tr key={row.membershipId} className="border-b last:border-0">
                  <th
                    scope="row"
                    className="sticky left-0 z-10 bg-card p-3 text-left font-normal"
                  >
                    <div className="flex items-center gap-2.5">
                      <BlobAvatar
                        seed={row.studentName}
                        className="size-8 shrink-0"
                      />
                      <div className="min-w-0">
                        <Link
                          href={`/giaovien/hoc-vien/${encodeURIComponent(row.studentId)}`}
                          className="block truncate font-medium hover:text-primary hover:underline"
                        >
                          {row.studentName}
                        </Link>
                        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                          {row.studentCode}
                          {row.streak >= 3 && (
                            <span
                              title={t("m03GridStreak", { count: row.streak })}
                              className="inline-flex items-center gap-0.5 rounded-full bg-orange-500/12 px-1.5 text-orange-700 dark:text-orange-300"
                            >
                              <Flame aria-hidden className="size-3" />
                              {row.streak}
                            </span>
                          )}
                          {row.warning && (
                            <span
                              title={t("m03AttendanceWarning")}
                              className="inline-flex text-rose-600 dark:text-rose-400"
                            >
                              <TriangleAlert
                                aria-label={t("m03AttendanceWarning")}
                                className="size-3.5"
                              />
                            </span>
                          )}
                        </span>
                      </div>
                    </div>
                  </th>
                  {visible.map(({ lesson, index }, col) => {
                    const cell = row.cells[index]!;
                    const draft =
                      editing.draftFor(lesson)[row.membershipId] ?? null;
                    return (
                      <td
                        key={lesson.id}
                        className={cn(
                          "p-1.5 text-center",
                          new Date(lesson.startsAt).toDateString() === today &&
                            "bg-primary/5",
                          lesson.state === "cancelled" && "bg-muted/40",
                        )}
                        onMouseEnter={() => {
                          hover.current = { row: rowIndex, col };
                        }}
                        onMouseLeave={() => {
                          hover.current = null;
                        }}
                      >
                        <CellButton
                          lesson={lesson}
                          cell={cell}
                          draft={draft}
                          studentName={row.studentName}
                          editable={!readOnly && cellEditable(lesson, cell)}
                          id={`${rowIndex}-${col}`}
                          tabIndex={rowIndex === 0 && col === 0 ? 0 : -1}
                          onKeyDown={(event) => onCellKey(event, rowIndex, col)}
                          onOpen={(anchor) =>
                            setEditor({
                              lessonIndex: index,
                              rowIndex,
                              preset: null,
                              anchor,
                            })
                          }
                        />
                      </td>
                    );
                  })}
                  <td className="p-3 text-right font-semibold tabular-nums">
                    {rate(row.rate)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t bg-muted/30 text-xs">
                <th
                  scope="row"
                  className="sticky left-0 z-10 bg-muted p-3 text-left font-semibold uppercase tracking-wide text-muted-foreground"
                >
                  {t("m03GridFooterLabel")}
                </th>
                {visible.map(({ lesson, index }) => (
                  <td key={lesson.id} className="p-1.5 text-center">
                    <ColumnFooter
                      lesson={lesson}
                      summary={summaries[index]!}
                      readOnly={readOnly}
                      saving={editing.savingLessons.has(lesson.id)}
                      onSave={() =>
                        void editing.saveLesson(lesson, rows, index, {
                          classStatus: data.classroom.status,
                        })
                      }
                    />
                  </td>
                ))}
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      {/* Điện thoại: chọn buổi rồi điểm danh ở chế độ "Buổi" */}
      <div className="space-y-2 md:hidden">
        <p className="text-sm text-muted-foreground">
          {t("m03GridMobileHint")}
        </p>
        <ul className="divide-y rounded-2xl border bg-card">
          {[...filtered].reverse().map(({ lesson, index }) => {
            const s = summaries[index]!;
            return (
              <li key={lesson.id}>
                <Link
                  href={attendanceHref(classId, lesson.id)}
                  className={cn(
                    "flex items-center justify-between gap-3 p-3",
                    // Làm nhạt bằng màu chữ phụ (đạt tương phản 4.5:1), không
                    // dùng opacity: opacity kéo chữ muted xuống ~2.5:1.
                    lesson.state !== "open" &&
                      "bg-muted/30 text-muted-foreground",
                  )}
                >
                  <span>
                    <span className="font-medium">{lesson.code}</span>
                    <span className="block text-xs text-muted-foreground">
                      {dateLabel(lesson.startsAt)}
                    </span>
                  </span>
                  <ColumnFooter
                    lesson={lesson}
                    summary={s}
                    readOnly
                    saving={false}
                    onSave={() => undefined}
                  />
                </Link>
              </li>
            );
          })}
        </ul>
      </div>

      {/* Thanh dính đáy: các buổi đã điểm đủ nhưng chưa lưu */}
      {!readOnly && ready.length > 0 && (
        <div className="sticky bottom-4 z-30 hidden md:block">
          <div className="mx-auto flex max-w-xl items-center justify-between gap-3 rounded-2xl border bg-card p-3 pl-4 shadow-lg">
            <span className="text-sm">
              {t("m03GridReadyBar", { count: ready.length })}
            </span>
            <Button onClick={() => setConfirm(true)} disabled={savingAll}>
              {t("m03GridSaveAll")}
            </Button>
          </div>
        </div>
      )}

      <div id="don-bao-vang" className="scroll-mt-20">
        <AbsenceReviewPanel
          classId={classId}
          onChanged={() => void onReload()}
        />
      </div>

      <Popover
        open={Boolean(editor)}
        onOpenChange={(open) => {
          if (!open) setEditor(null);
        }}
      >
        {editor && editorState && (
          <PopoverContent
            anchor={editor.anchor}
            side="bottom"
            align="center"
            className="w-[min(22rem,calc(100vw-2rem))]"
          >
            <AttendanceCellEditor
              key={`${editorState.lesson.id}-${editorState.row.membershipId}-${editor.preset}`}
              lesson={editorState.lesson}
              cell={editorState.cell}
              studentName={editorState.row.studentName}
              membershipId={editorState.row.membershipId}
              draft={
                editing.draftFor(editorState.lesson)[
                  editorState.row.membershipId
                ] ?? null
              }
              preset={editor.preset}
              detailHref={attendanceHref(classId, editorState.lesson.id)}
              onDraft={(entry) =>
                editing.setMark(
                  editorState.lesson,
                  editorState.row.membershipId,
                  // Trùng mặc định và không có ghi chú/phút muộn → không cần nháp.
                  entry &&
                    entry.status === suggestedMark(editorState.cell) &&
                    !entry.studentNote &&
                    entry.lateMinutes == null
                    ? null
                    : entry,
                )
              }
              onCorrect={editing.correct}
              onClose={() => setEditor(null)}
            />
          </PopoverContent>
        )}
      </Popover>

      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t("m03GridConfirmTitle", { count: ready.length })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {ready.map((r) => r.lesson.code).join(", ")}.{" "}
              {t("m03GridConfirmBody")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("actionCancel")}</AlertDialogCancel>
            <AlertDialogAction
              disabled={savingAll}
              onClick={() => void saveAll()}
            >
              {t("m03GridConfirmAction")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

function ColumnHeader({
  lesson,
  today,
  href,
  label,
}: {
  lesson: GridLesson;
  today: boolean;
  href: string;
  label: string;
}) {
  const t = useTranslations();
  return (
    <th
      scope="col"
      className={cn(
        "min-w-16 p-2 text-center align-top",
        // Nền/chữ theo cặp accent: đạt 4.5:1 cả Sáng lẫn Tối (text-primary
        // trên bg-primary/10 chỉ ~4.3:1).
        today && "bg-accent",
        lesson.state === "cancelled" && "opacity-60",
      )}
    >
      <div className="flex items-start justify-center gap-0.5">
        <Link
          href={href}
          className={cn(
            "rounded-md px-1 text-sm font-semibold hover:text-primary hover:underline",
            today && "text-accent-foreground",
            lesson.state === "cancelled" && "line-through",
          )}
          title={lesson.title ?? undefined}
        >
          {lesson.code}
        </Link>
      </div>
      <div className="text-[0.7rem] font-normal text-muted-foreground">
        {today ? t("m03GridToday") : label}
      </div>
      {lesson.pendingAbsences > 0 && (
        <a
          href="#don-bao-vang"
          title={t("m03GridAbsenceBadge", { count: lesson.pendingAbsences })}
          className="mt-1 inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-1.5 text-[0.7rem] font-medium text-amber-800 dark:text-amber-300"
        >
          <span className="size-1.5 rounded-full bg-amber-500" />
          {lesson.pendingAbsences}
        </a>
      )}
    </th>
  );
}

function CellButton({
  lesson,
  cell,
  draft,
  studentName,
  editable,
  id,
  tabIndex,
  onKeyDown,
  onOpen,
}: {
  lesson: GridLesson;
  cell: GridCell;
  draft: Entry | null;
  studentName: string;
  editable: boolean;
  id: string;
  tabIndex: number;
  onKeyDown: (event: React.KeyboardEvent<HTMLElement>) => void;
  onOpen: (anchor: HTMLElement) => void;
}) {
  const t = useTranslations();
  // Buổi đang mở: ô luôn có dấu — đã lưu, đã đổi (nháp) hoặc mặc định (M03).
  const shown =
    lesson.state === "open" && cell.eligible
      ? effectiveMark(cell, draft)
      : null;
  const style = shown ? MARK_STYLE[shown.mark] : null;
  const isDraft = shown?.source === "draft";
  const isDefault = shown?.source === "default";
  const description =
    lesson.state === "cancelled"
      ? t("m03GridCellCancelled")
      : !cell.eligible
        ? t("m03GridCellIneligible")
        : lesson.state === "upcoming"
          ? t("m03GridCellUpcoming")
          : !style
            ? ""
            : isDraft
              ? t("m03GridCellDraft", { status: t(style.key) })
              : isDefault
                ? t("m03GridCellDefault", { status: t(style.key) })
                : t(style.key);
  const label = `${studentName}, ${lesson.code}: ${description}`;
  const dot = cell.absence?.status === "PENDING" && (
    <span
      aria-hidden
      className="absolute -top-0.5 -right-0.5 size-2 rounded-full bg-amber-500 ring-2 ring-card"
    />
  );
  const shape =
    "relative mx-auto flex size-9 items-center justify-center rounded-lg border text-xs transition-colors";
  if (!editable) {
    const placeholder =
      lesson.state === "cancelled" || !cell.eligible
        ? "—"
        : lesson.state === "upcoming"
          ? "·"
          : "";
    return (
      <span
        data-cell={id}
        tabIndex={tabIndex}
        onKeyDown={onKeyDown}
        role="img"
        aria-label={label}
        title={cell.studentNote ?? description}
        className={cn(
          shape,
          "outline-none focus-visible:ring-2 focus-visible:ring-ring",
          style
            ? cn(
                style.color,
                !shown || shown.source === "saved" ? "" : "border-dashed",
                isDefault && "opacity-55",
              )
            : "border-transparent text-muted-foreground",
        )}
      >
        {style ? <style.icon aria-hidden className="size-4" /> : placeholder}
        {dot}
      </span>
    );
  }
  return (
    <button
      type="button"
      data-cell={id}
      tabIndex={tabIndex}
      aria-label={label}
      aria-haspopup="dialog"
      title={cell.studentNote ?? draft?.studentNote ?? undefined}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          onOpen(event.currentTarget);
          return;
        }
        onKeyDown(event);
      }}
      onClick={(event) => onOpen(event.currentTarget)}
      className={cn(
        shape,
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
        style &&
          cn(
            style.color,
            isDraft && "border-dashed",
            isDefault && "border-dashed opacity-55 hover:opacity-100",
          ),
      )}
    >
      {style && <style.icon aria-hidden className="size-4" />}
      {dot}
    </button>
  );
}

function ColumnFooter({
  lesson,
  summary,
  readOnly,
  saving,
  onSave,
}: {
  lesson: GridLesson;
  summary: ReturnType<typeof columnSummary>;
  readOnly: boolean;
  saving: boolean;
  onSave: () => void;
}) {
  const t = useTranslations();
  if (lesson.state === "cancelled")
    return (
      <span className="text-muted-foreground">{t("m03GridCancelled")}</span>
    );
  if (lesson.state === "upcoming")
    return (
      <span className="text-muted-foreground">
        {t("m03GridExpected", { count: summary.eligible })}
      </span>
    );
  const done = summary.saved === summary.eligible;
  if (done)
    return (
      <span className="font-medium tabular-nums text-emerald-700 dark:text-emerald-300">
        {summary.saved}/{summary.eligible}
      </span>
    );
  // Chưa lưu: chỉ có một việc là Lưu (ô chưa đổi lấy mặc định Có mặt).
  if (readOnly)
    return (
      <span className="font-medium text-amber-700 dark:text-amber-300">
        {t("m03GridUnsaved")}
      </span>
    );
  return (
    <Button
      size="xs"
      variant={summary.drafted > 0 ? "default" : "outline"}
      disabled={saving}
      onClick={(event) => {
        event.preventDefault();
        onSave();
      }}
      aria-label={t("m03GridSaveLesson", { code: lesson.code })}
    >
      {t("m03GridSave")}
    </Button>
  );
}

function Legend() {
  const t = useTranslations();
  const kbd =
    "rounded border bg-muted px-1.5 py-0.5 font-mono text-[0.7rem] text-foreground";
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border bg-muted/30 px-4 py-2.5 text-xs text-muted-foreground">
      <span>{t("m03GridLegendHint")}</span>
      {MARKS.map((mark) => {
        const s = MARK_STYLE[mark];
        return (
          <span key={mark} className="inline-flex items-center gap-1.5">
            <s.icon aria-hidden className={cn("size-3.5", s.text)} />
            {t(s.key)}
            <kbd className={kbd}>{MARK_TO_KEY[mark]}</kbd>
          </span>
        );
      })}
      <span className="inline-flex items-center gap-1.5">
        {t("m03GridLegendClear")}
        <kbd className={kbd}>Space</kbd>
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="size-3.5 rounded border border-dashed border-foreground/40" />
        {t("m03GridLegendDraft")}
      </span>
      <span>· {t("m03GridLegendUpcoming")}</span>
      <span>— {t("m03GridLegendIneligible")}</span>
      <span className="inline-flex items-center gap-1.5">
        <span className="size-2 rounded-full bg-amber-500" />
        {t("m03GridLegendPendingAbsence")}
      </span>
      <span>{t("m03GridLegendArrows")}</span>
    </div>
  );
}
