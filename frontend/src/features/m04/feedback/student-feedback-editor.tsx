"use client";
import { useRef, useState } from "react";
import Link from "next/link";
import {
  Check,
  CloudAlert,
  GitCompareArrows,
  LoaderCircle,
  RotateCw,
  Send,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import {
  FEEDBACK_LIMITS,
  FEEDBACK_TAGS,
  feedbackSendable,
  feedbackState,
  type FeedbackRating,
} from "@qllh/domain/client";
import type { MessageKey } from "@qllh/i18n";
import { Button } from "@qllh/ui/components/button";
import { Input } from "@qllh/ui/components/input";
import { Popover, PopoverContent } from "@qllh/ui/components/popover";
import { Textarea } from "@qllh/ui/components/textarea";
import { cn } from "@qllh/ui/lib/utils";
import { AttendanceCellEditor } from "@/features/m03/attendance/grid/attendance-cell-editor";
import {
  effectiveMark,
  suggestedMark,
  type Entry,
  type GridCell,
  type GridLesson,
} from "@/features/m03/attendance/grid/grid-logic";
import type { useAttendanceEditing } from "@/features/m03/attendance/grid/use-attendance-editing";
import { attendanceHref } from "@/features/m03/attendance/links";
import {
  StatusBadge,
  StatusSegment,
  type Mark,
} from "@/features/m03/attendance/status";
import { FeedbackStateBadge, RatingPicker } from "./rating";
import type { SaveStatus } from "./use-feedback-drafts";
import type { BoardStudent, FeedbackContent } from "./types";

type Editing = ReturnType<typeof useAttendanceEditing>;

export const initials = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .slice(-2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");

/**
 * Khung nhận xét một học viên: điểm danh (bộ xử lý dùng chung với tab Điểm
 * danh), mức đánh giá, thẻ nhanh, nhãn tự do, lời nhắn. Tự lưu nháp.
 */
export function StudentFeedbackEditor({
  classId,
  student,
  content,
  editable,
  attendance,
  onChange,
  onSend,
  onRetry,
  onResolve,
}: {
  classId: string;
  student: BoardStudent;
  content: FeedbackContent & { status: SaveStatus | null };
  /** Lưu lại bản nháp bị lỗi mạng/máy chủ. */
  onRetry?: () => void;
  /** Xung đột phiên bản: giữ bản đang soạn hay dùng bản đã lưu. */
  onResolve?: (choice: "mine" | "server") => void;
  editable: boolean;
  attendance: {
    lesson: GridLesson;
    cell: GridCell;
    editing: Editing;
  } | null;
  onChange: (patch: Partial<FeedbackContent>) => void;
  onSend: () => void;
}) {
  const t = useTranslations();
  const format = useFormatter();
  const sent = student.feedback.sent;
  const state = feedbackState(content, sent);
  const sendable = feedbackSendable(state, content.rating);

  return (
    <article className="overflow-hidden rounded-xl border bg-card shadow-xs">
      <header className="flex flex-wrap items-center gap-3 border-b px-4 py-3">
        <span
          aria-hidden
          className="grid size-10 shrink-0 place-items-center rounded-full bg-primary/10 text-sm font-semibold text-primary"
        >
          {initials(student.studentName)}
        </span>
        {/* Màn hẹp: giữ tên đủ chỗ, chỉ báo lưu/trạng thái xuống hàng dưới. */}
        <div className="min-w-40 flex-1">
          <h2 className="truncate text-base font-semibold">
            {student.studentName}
          </h2>
          <p className="truncate text-xs text-muted-foreground">
            {student.studentCode} ·{" "}
            <Link
              href={`/giaovien/hoc-vien/${encodeURIComponent(student.studentId)}`}
              className="hover:text-foreground hover:underline"
            >
              {t("m04FbOpenProfile")}
            </Link>
          </p>
        </div>
        <div className="ml-auto flex items-center gap-3">
          <SaveIndicator status={content.status} onRetry={onRetry} />
          <FeedbackStateBadge state={state} />
        </div>
      </header>

      <div className="space-y-6 p-4 sm:p-5">
        {content.status === "conflict" ? (
          <ConflictNotice saved={student.feedback} onResolve={onResolve} />
        ) : null}
        {attendance ? (
          <AttendanceRow
            classId={classId}
            studentName={student.studentName}
            membershipId={student.membershipId}
            editable={editable}
            {...attendance}
          />
        ) : null}

        <section className="space-y-3">
          <h3 className="text-sm font-semibold">{t("m04FbRatingQuestion")}</h3>
          <RatingPicker
            value={content.rating}
            label={t("m04FbRatingQuestion")}
            disabled={!editable}
            // Thẻ nhanh thuộc từng mức: đổi mức thì bỏ thẻ cũ (Q02).
            onChange={(rating) =>
              onChange(
                rating === content.rating ? { rating } : { rating, tags: [] },
              )
            }
          />
        </section>

        <QuickTags
          rating={content.rating}
          tags={content.tags}
          disabled={!editable}
          onChange={(tags) => onChange({ tags })}
        />

        <CustomTags
          tags={content.customTags}
          disabled={!editable}
          onChange={(customTags) => onChange({ customTags })}
        />

        <section className="space-y-2">
          <div className="flex items-baseline justify-between gap-2">
            <label
              htmlFor={`fb-message-${student.membershipId}`}
              className="text-sm font-semibold"
            >
              {t("m04FbMessage")}
            </label>
            <span className="text-xs text-muted-foreground tabular-nums">
              {content.message.length}/{FEEDBACK_LIMITS.messageMax}
            </span>
          </div>
          <Textarea
            id={`fb-message-${student.membershipId}`}
            value={content.message}
            disabled={!editable}
            maxLength={FEEDBACK_LIMITS.messageMax}
            rows={4}
            placeholder={t("m04FbMessagePlaceholder")}
            onChange={(event) => onChange({ message: event.target.value })}
            className="min-h-28 resize-y"
          />
        </section>
      </div>

      <footer className="flex flex-wrap items-center gap-3 border-t bg-muted/30 px-4 py-3">
        <div className="min-w-0 flex-1 text-xs text-muted-foreground">
          {state === "CHANGED" ? (
            <p className="text-orange-700 dark:text-orange-300">
              {t("m04FbChangedHint")}
            </p>
          ) : sent ? (
            <p>
              {t("m04FbSentAt", {
                time: format.dateTime(new Date(sent.sentAt), {
                  day: "numeric",
                  month: "numeric",
                  hour: "2-digit",
                  minute: "2-digit",
                }),
              })}
              {sent.sendCount > 1
                ? ` · ${t("m04FbSentTimes", { count: sent.sendCount })}`
                : ""}
            </p>
          ) : !content.rating && state === "DRAFT" ? (
            <p>{t("m04FbNeedRating")}</p>
          ) : null}
        </div>
        {editable && (sendable || state === "DRAFT") ? (
          <Button size="lg" disabled={!sendable} onClick={onSend}>
            <Send aria-hidden />
            {state === "CHANGED" ? t("m04FbSendUpdate") : t("m04FbSendOne")}
          </Button>
        ) : null}
      </footer>
    </article>
  );
}

function SaveIndicator({
  status,
  onRetry,
}: {
  status: SaveStatus | null;
  onRetry?: () => void;
}) {
  const t = useTranslations();
  if (!status) return null;
  if (status === "conflict")
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-800 dark:text-amber-200">
        <GitCompareArrows aria-hidden className="size-3.5" />
        {t("m04FbConflictBadge")}
      </span>
    );
  if (status === "error")
    return (
      <span
        role="alert"
        className="inline-flex items-center gap-1 text-xs text-destructive"
      >
        <CloudAlert aria-hidden className="size-3.5" />
        {t("m04FbSaveFailed")}
        {onRetry ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-destructive"
            onClick={onRetry}
          >
            <RotateCw aria-hidden />
            {t("m04FbRetry")}
          </Button>
        ) : null}
      </span>
    );
  const saving = status === "pending" || status === "saving";
  return (
    <span
      aria-live="polite"
      className="inline-flex items-center gap-1 text-xs text-muted-foreground"
    >
      {saving ? (
        <LoaderCircle aria-hidden className="size-3.5 animate-spin" />
      ) : (
        <Check aria-hidden className="size-3.5" />
      )}
      {saving ? t("m04FbSaving") : t("m04FbSaved")}
    </span>
  );
}

/**
 * Bản nhận xét vừa được lưu ở tab/thiết bị khác: hiện bản đã lưu để so với bản
 * đang soạn (vẫn ở các ô bên dưới) và để giáo viên chọn. Không tự ghi đè.
 */
function ConflictNotice({
  saved,
  onResolve,
}: {
  saved: FeedbackContent;
  onResolve?: (choice: "mine" | "server") => void;
}) {
  const t = useTranslations();
  return (
    <div
      role="alert"
      className="space-y-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-100"
    >
      <p className="font-semibold">{t("m04FbConflictTitle")}</p>
      <p>{t("m04FbConflictBody")}</p>
      <blockquote className="max-h-32 overflow-y-auto rounded-lg border bg-card p-2 whitespace-pre-wrap text-card-foreground">
        {saved.message.trim() || t("m04FbConflictEmpty")}
      </blockquote>
      {onResolve ? (
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" onClick={() => onResolve("mine")}>
            {t("m04FbKeepMine")}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => onResolve("server")}
          >
            {t("m04FbUseServer")}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/**
 * Điểm danh của học viên trong buổi — đúng luồng chuẩn: buổi chưa lưu thì đổi
 * vào nháp (mặc định Có mặt); ô đã lưu thì sửa qua hộp có lý do.
 */
function AttendanceRow({
  classId,
  studentName,
  membershipId,
  editable,
  lesson,
  cell,
  editing,
}: {
  classId: string;
  studentName: string;
  membershipId: string;
  editable: boolean;
  lesson: GridLesson;
  cell: GridCell;
  editing: Editing;
}) {
  const t = useTranslations();
  const anchor = useRef<HTMLDivElement>(null);
  const [editor, setEditor] = useState<{ preset: Mark | null } | null>(null);
  const draft = editing.draftFor(lesson)[membershipId] ?? null;
  const shown = effectiveMark(cell, draft);
  const saved = Boolean(cell.status && cell.attendanceId);
  const canEdit = editable && lesson.state === "open" && cell.eligible;
  const absent =
    shown.mark === "EXCUSED_ABSENCE" || shown.mark === "UNEXCUSED_ABSENCE";

  const setDraft = (entry: Entry | null) =>
    editing.setMark(
      lesson,
      membershipId,
      // Trùng mặc định và không có ghi chú/phút muộn → không cần nháp.
      entry &&
        entry.status === suggestedMark(cell) &&
        !entry.studentNote &&
        entry.lateMinutes == null
        ? null
        : entry,
    );

  const choose = (mark: Mark) => {
    if (mark === shown.mark) return;
    if (saved) {
      setEditor({ preset: mark });
      return;
    }
    setDraft({
      membershipId,
      status: mark,
      lateMinutes: mark === "LATE" ? (draft?.lateMinutes ?? null) : null,
      earlyLeaveMinutes: draft?.earlyLeaveMinutes ?? null,
      studentNote: draft?.studentNote ?? null,
    });
  };

  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">{t("m04FbAttendance")}</h3>
        {canEdit ? (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t("m04FbEditAttendance", { name: studentName })}
            title={t("m04FbEditAttendance", { name: studentName })}
            onClick={() => setEditor({ preset: null })}
          >
            <SlidersHorizontal aria-hidden />
          </Button>
        ) : null}
      </div>
      <div ref={anchor}>
        {canEdit ? (
          <StatusSegment
            value={shown.mark}
            onChange={choose}
            label={t("m04FbAttendance")}
          />
        ) : (
          <StatusBadge status={shown.mark} />
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        {absent
          ? t("m04FbAbsentHint")
          : saved
            ? t("m04FbAttendanceSaved")
            : t("m04FbAttendanceDefault")}
      </p>
      <Popover
        open={Boolean(editor)}
        onOpenChange={(open) => {
          if (!open) setEditor(null);
        }}
      >
        {editor && anchor.current ? (
          <PopoverContent
            anchor={anchor.current}
            side="bottom"
            align="center"
            className="w-[min(22rem,calc(100vw-2rem))]"
          >
            <AttendanceCellEditor
              key={`${lesson.id}-${membershipId}-${editor.preset}`}
              lesson={lesson}
              cell={cell}
              studentName={studentName}
              membershipId={membershipId}
              draft={draft}
              preset={editor.preset}
              detailHref={attendanceHref(classId, lesson.id)}
              onDraft={setDraft}
              onCorrect={editing.correct}
              onClose={() => setEditor(null)}
            />
          </PopoverContent>
        ) : null}
      </Popover>
    </section>
  );
}

function QuickTags({
  rating,
  tags,
  disabled,
  onChange,
}: {
  rating: FeedbackRating | null;
  tags: readonly string[];
  disabled: boolean;
  onChange: (tags: string[]) => void;
}) {
  const t = useTranslations();
  return (
    <section className="space-y-2">
      <h3 className="text-sm font-semibold">{t("m04FbQuickTags")}</h3>
      {rating ? (
        <div className="flex flex-wrap gap-2">
          {FEEDBACK_TAGS[rating].map((tag) => {
            const on = tags.includes(tag);
            return (
              <button
                key={tag}
                type="button"
                aria-pressed={on}
                disabled={disabled}
                onClick={() =>
                  onChange(on ? tags.filter((x) => x !== tag) : [...tags, tag])
                }
                className={cn(
                  "inline-flex min-h-9 items-center gap-1 rounded-full border px-3 text-sm transition-colors",
                  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-60",
                  on
                    ? "border-primary bg-primary text-primary-foreground"
                    : "bg-background hover:bg-muted",
                )}
              >
                {on ? <Check aria-hidden className="size-3.5" /> : null}
                {t(`m04FeedbackTag_${tag}` as MessageKey)}
              </button>
            );
          })}
        </div>
      ) : (
        <p className="rounded-lg border border-dashed px-3 py-2.5 text-sm text-muted-foreground">
          {t("m04FbQuickTagsEmpty")}
        </p>
      )}
    </section>
  );
}

function CustomTags({
  tags,
  disabled,
  onChange,
}: {
  tags: readonly string[];
  disabled: boolean;
  onChange: (tags: string[]) => void;
}) {
  const t = useTranslations();
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const full = tags.length >= FEEDBACK_LIMITS.customTagsMax;
  const add = () => {
    const value = text.trim();
    if (!value) return;
    if (
      tags.some((tag) => tag.toLocaleLowerCase() === value.toLocaleLowerCase())
    ) {
      setError(t("m04FbCustomTagDuplicate"));
      return;
    }
    if (full) return;
    onChange([...tags, value]);
    setText("");
    setError(null);
  };
  return (
    <section className="space-y-2">
      <h3 className="text-sm font-semibold">{t("m04FbCustomTag")}</h3>
      {tags.length ? (
        <ul className="flex flex-wrap gap-2">
          {tags.map((tag) => (
            <li
              key={tag}
              className="inline-flex min-h-8 items-center gap-1 rounded-full border border-dashed pr-1 pl-3 text-sm"
            >
              {tag}
              {!disabled ? (
                <button
                  type="button"
                  aria-label={t("m04FbRemoveTag", { tag })}
                  onClick={() => onChange(tags.filter((x) => x !== tag))}
                  className="grid size-6 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <X aria-hidden className="size-3.5" />
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {!disabled && !full ? (
        <Input
          value={text}
          maxLength={FEEDBACK_LIMITS.customTagMax}
          placeholder={t("m04FbCustomTagPlaceholder")}
          aria-label={t("m04FbCustomTag")}
          onChange={(event) => {
            setText(event.target.value);
            setError(null);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === ",") {
              event.preventDefault();
              add();
            }
          }}
          onBlur={add}
          className="h-10 sm:max-w-sm"
        />
      ) : null}
      <p
        className={cn(
          "text-xs",
          error ? "text-destructive" : "text-muted-foreground",
        )}
      >
        {error ??
          t("m04FbCustomTagLimit", {
            max: FEEDBACK_LIMITS.customTagsMax,
            len: FEEDBACK_LIMITS.customTagMax,
          })}
      </p>
    </section>
  );
}
