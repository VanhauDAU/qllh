"use client";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { GitCompareArrows, History, Loader2 } from "lucide-react";
import { Button } from "@qllh/ui/components/button";
import type { Entry } from "./draft-merge";
import type { GridLesson, GridRow } from "./grid/grid-logic";
import type {
  LessonConflict,
  useAttendanceEditing,
} from "./grid/use-attendance-editing";
import { StatusBadge } from "./status";

const FIRST = 4;

export type ConflictRow = {
  membershipId: string;
  studentName: string;
  mine: Entry;
  theirs: Entry;
};

/**
 * Hộp so sánh từng ô điểm danh hai nơi chấm khác nhau (AUD3-01, AUD3-02).
 * Không có gì bị ghi đè cho tới khi giáo viên bấm chọn; một hành động chính.
 */
export function AttendanceConflictNotice({
  kind,
  code,
  rows,
  historical = false,
  embedded = false,
  onResolve,
}: {
  kind: LessonConflict["kind"];
  code: string;
  rows: readonly ConflictRow[];
  /** Có ô quá hạn sửa thường: phải xác nhận "sửa lịch sử" (M03 8.7). */
  historical?: boolean;
  embedded?: boolean;
  onResolve: (
    choice: "mine" | "server",
    historicalAdjustment: boolean,
  ) => unknown;
}) {
  const t = useTranslations();
  const [busy, setBusy] = useState<"mine" | "server" | null>(null);
  const [all, setAll] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const shown = all ? rows : rows.slice(0, FIRST);
  const choose = async (choice: "mine" | "server") => {
    setBusy(choice);
    try {
      await onResolve(choice, historical && confirmed);
    } finally {
      setBusy(null);
    }
  };
  return (
    <section
      role="alert"
      className="grid gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-950 sm:p-4 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-100"
    >
      <div className="flex min-w-0 items-start gap-2">
        <GitCompareArrows aria-hidden className="mt-0.5 size-4 shrink-0" />
        <div className="min-w-0">
          <p className="text-sm font-semibold">
            {t(
              kind === "draft"
                ? "m03ConflictDraftTitle"
                : "m03ConflictSavedTitle",
              { code, count: rows.length },
            )}
          </p>
          <p className="text-xs opacity-90">{t("m03ConflictBody")}</p>
        </div>
      </div>
      <ul className="divide-y divide-amber-200 rounded-lg border border-amber-200 bg-card text-card-foreground dark:divide-border dark:border-border">
        {shown.map((row) => (
          <li
            key={row.membershipId}
            className="grid gap-2 px-3 py-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_minmax(0,1.2fr)] sm:items-center"
          >
            <span className="truncate text-sm font-medium">
              {row.studentName}
            </span>
            <Side label={t("m03ConflictMine")} entry={row.mine} />
            <Side
              label={t(
                kind === "draft" ? "m03ConflictTheirs" : "m03ConflictSaved",
              )}
              entry={row.theirs}
            />
          </li>
        ))}
      </ul>
      {rows.length > shown.length ? (
        <button
          type="button"
          className="min-h-9 w-fit text-sm font-medium underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onClick={() => setAll(true)}
        >
          {t("m03ConflictMore", { count: rows.length - shown.length })}
        </button>
      ) : null}
      {historical ? (
        <label className="flex items-start gap-2 text-xs">
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(event) => setConfirmed(event.target.checked)}
            className="mt-0.5 size-4"
          />
          <History aria-hidden className="mt-0.5 size-3.5 shrink-0" />
          {t("m03GridHistorical")}
        </label>
      ) : null}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button
          variant="outline"
          className="min-h-11 text-foreground"
          disabled={busy !== null}
          onClick={() => void choose("server")}
        >
          {busy === "server" ? (
            <Loader2 aria-hidden className="animate-spin" />
          ) : null}
          {t(kind === "draft" ? "m03ConflictUseTheirs" : "m03ConflictUseSaved")}
        </Button>
        <Button
          variant={embedded ? "outline" : "default"}
          className="min-h-11"
          disabled={busy !== null || (historical && !confirmed)}
          onClick={() => void choose("mine")}
        >
          {busy === "mine" ? (
            <Loader2 aria-hidden className="animate-spin" />
          ) : null}
          {t("m03ConflictKeepMine")}
        </Button>
      </div>
    </section>
  );
}

function Side({ label, entry }: { label: string; entry: Entry }) {
  const t = useTranslations();
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs">
      <span className="w-16 shrink-0 text-muted-foreground sm:w-auto">
        {label}
      </span>
      <StatusBadge status={entry.status} />
      {entry.status === "LATE" && entry.lateMinutes ? (
        <span>
          {entry.lateMinutes} {t("m03AttendanceMinutes")}
        </span>
      ) : null}
      {entry.studentNote?.trim() ? (
        <span className="min-w-0 truncate" title={entry.studentNote}>
          {t("m03ConflictNote", { note: entry.studentNote })}
        </span>
      ) : null}
    </div>
  );
}

/** Mọi buổi đang có xung đột của lớp (chế độ Bảng và tab Nhận xét). */
export function AttendanceConflicts({
  editing,
  lessons,
  rows,
  readOnly,
  lessonId,
}: {
  editing: ReturnType<typeof useAttendanceEditing>;
  lessons: readonly GridLesson[];
  rows: readonly GridRow[];
  readOnly: boolean;
  lessonId?: string;
}) {
  if (readOnly) return null;
  return lessons.map((lesson, index) => {
    if (lessonId && lesson.id !== lessonId) return null;
    const conflict = editing.conflictFor(lesson, rows, index);
    return conflict ? (
      <LessonConflictNotice
        key={lesson.id}
        lesson={lesson}
        conflict={conflict}
        resolve={editing.resolveConflict}
        embedded={Boolean(lessonId)}
      />
    ) : null;
  });
}

function LessonConflictNotice({
  lesson,
  conflict,
  resolve,
  embedded,
}: {
  embedded: boolean;
  lesson: GridLesson;
  conflict: LessonConflict;
  resolve: ReturnType<typeof useAttendanceEditing>["resolveConflict"];
}) {
  // Hai bản đã giống nhau (nơi khác lưu đúng như bạn chấm): không hỏi nữa.
  const settled = conflict.items.length === 0;
  useEffect(() => {
    if (settled) void resolve(lesson, conflict, "server");
  }, [conflict, lesson, resolve, settled]);
  if (settled) return null;
  return (
    <AttendanceConflictNotice
      embedded={embedded}
      kind={conflict.kind}
      code={lesson.code}
      rows={conflict.items}
      historical={
        conflict.kind === "saved" &&
        conflict.items.some((item) => item.cell.historical)
      }
      onResolve={(choice, historical) =>
        resolve(lesson, conflict, choice, historical)
      }
    />
  );
}
