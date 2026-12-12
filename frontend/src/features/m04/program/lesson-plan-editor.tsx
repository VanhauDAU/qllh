"use client";
import { useEffect, useId, useState } from "react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import {
  AlertCircle,
  BookOpenCheck,
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Copy,
  FileStack,
  Loader2,
  Lock,
  MoreHorizontal,
  NotebookText,
  PackageOpen,
  PencilLine,
  Printer,
  Save,
  Target,
} from "lucide-react";
import {
  LESSON_PLAN_LIMITS as L,
  lessonPlanIsEmpty,
  type LessonPlanContent,
} from "@qllh/domain/client";
import { Button } from "@qllh/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@qllh/ui/components/dropdown-menu";
import { Input } from "@qllh/ui/components/input";
import { Skeleton } from "@qllh/ui/components/skeleton";
import { toast } from "@qllh/ui/components/sonner";
import { Textarea } from "@qllh/ui/components/textarea";
import { cn } from "@qllh/ui/lib/utils";
import { MascotNotice } from "@/features/mascot";
import { apiRequest, useErrorText } from "@/lib/api-client";
import { useApiQuery } from "@/lib/api-query";
import { useLiveRefresh } from "@/features/realtime/use-live-refresh";
import { LessonDocumentsSection } from "../library/lesson-documents";
import {
  ApplyTemplateDialog,
  CopyFromLessonDialog,
  SaveTemplateDialog,
} from "./plan-dialogs";
import { PlanStepsEditor } from "./plan-steps";
import { card, PlanView } from "./plan-view";
import { lessonPlanPrintHtml, printHtml } from "./print-plan";
import type { LessonPlanData, ProgramLesson } from "./types";
import { AutosaveConflictNotice } from "@/components/autosave-conflict-notice";
import {
  type SaveStatus,
  useVersionedAutosave,
} from "@/lib/autosave/use-versioned-autosave";

type Plan = LessonPlanData["plan"];

const pick = (plan: Plan): LessonPlanContent => ({
  title: plan.title,
  objectives: plan.objectives,
  steps: plan.steps,
  content: plan.content,
  preparation: plan.preparation,
  studentNotes: plan.studentNotes,
  teacherNote: plan.teacherNote,
});

/**
 * Giáo án của một buổi trong tab Chương trình — nơi DUY NHẤT soạn giáo án
 * (ADR 0013, Q06/Q07). Tải bản mới nhất mỗi lần mở (không dùng bản cache để
 * tránh lệch phiên bản) rồi giao cho `PlanEditor`; tải lại thì dựng lại form.
 */
export function LessonPlanPanel({
  lessonId,
  lessons,
  onChanged,
  onStep,
  readOnly = false,
  embedded = false,
  copyAvailable = true,
  onUnsynced,
}: {
  lessonId: string;
  /** Tab chỉ đọc (lớp lưu trữ): khóa cả khi server cho ghi. */
  readOnly?: boolean;
  embedded?: boolean;
  copyAvailable?: boolean;
  onUnsynced?: (unsynced: boolean) => void;
  lessons: readonly ProgramLesson[];
  /** Giáo án đã lưu: làm mới danh sách buổi (chấm "đã soạn"). */
  onChanged: () => unknown;
  /** Buổi trước/sau (null = không có). */
  onStep?: { prev: (() => void) | null; next: (() => void) | null };
}) {
  const t = useTranslations();
  const errorText = useErrorText();
  const query = useApiQuery<LessonPlanData>(
    `/api/m04/lessons/${encodeURIComponent(lessonId)}/plan`,
  );
  // Giáo án vừa lưu, hoặc buổi vừa dời/hủy ở tab/thiết bị khác: tải lại; editor tự quyết có áp hay
  // không (đang soạn dở thì giữ bản đang soạn — `useVersionedAutosave`).
  useLiveRefresh(["program", "schedule"], () => query.refetch(), {
    enabled: !embedded,
  });
  const [epoch, setEpoch] = useState(0);
  const reload = async () => {
    await query.refetch();
    setEpoch((value) => value + 1);
    void onChanged();
  };

  if (query.error && !query.isFetching && (!embedded || !query.data))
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
  if (!query.data || !query.isFetchedAfterMount)
    return (
      <div className="grid gap-4" aria-busy>
        <Skeleton className="h-20 rounded-xl" />
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <Skeleton className="h-96 rounded-xl" />
          <Skeleton className="h-64 rounded-xl" />
        </div>
      </div>
    );
  return (
    <PlanEditor
      key={`${lessonId}:${epoch}`}
      data={
        readOnly && query.data.writable
          ? { ...query.data, writable: false }
          : query.data
      }
      lessons={lessons}
      reload={reload}
      onSaved={onChanged}
      onStep={onStep}
      embedded={embedded}
      copyAvailable={copyAvailable}
      onUnsynced={onUnsynced}
    />
  );
}

function PlanEditor({
  data,
  lessons,
  reload,
  onSaved,
  onStep,
  embedded,
  copyAvailable,
  onUnsynced,
}: {
  data: LessonPlanData;
  embedded: boolean;
  copyAvailable: boolean;
  onUnsynced?: (unsynced: boolean) => void;
  lessons: readonly ProgramLesson[];
  reload: () => Promise<void>;
  onSaved: () => unknown;
  onStep?: { prev: (() => void) | null; next: (() => void) | null };
}) {
  const t = useTranslations();
  const locale = useLocale();
  const format = useFormatter();
  const errorText = useErrorText();
  const ids = useId();
  const { lesson, writable } = data;
  const base = `/api/m04/lessons/${encodeURIComponent(lesson.id)}/plan`;
  const autosave = useVersionedAutosave<LessonPlanContent>({
    initial: pick(data.plan),
    version: data.plan.version,
    save: (value, expectedVersion) =>
      apiRequest<{ version: number }>(base, {
        method: "PUT",
        body: { ...value, expectedVersion },
      }),
    staleCode: "LESSON_PLAN_STALE",
    // Xung đột: giữ bản đang soạn, tải bản server mới nhất để giáo viên chọn
    // (không dựng lại form như trước — làm mất phần đang gõ).
    fetchLatest: async () => {
      const latest = await apiRequest<LessonPlanData>(base);
      return latest.ok
        ? { value: pick(latest.data.plan), version: latest.data.plan.version }
        : null;
    },
    // Chỉ sao lưu khi được sửa: bản sao gắn với buổi, khôi phục khi mở lại.
    backupKey: writable ? `lesson-plan:${lesson.id}` : undefined,
    onSaved,
    // Bản vừa tải lại qua realtime (máy khác vừa lưu): áp khi không soạn dở.
    remote: { value: pick(data.plan), version: data.plan.version },
  });
  const unsynced =
    autosave.saving || autosave.conflict || autosave.status === "error";
  useEffect(() => {
    onUnsynced?.(unsynced);
  }, [onUnsynced, unsynced]);
  useEffect(() => () => onUnsynced?.(false), [onUnsynced]);
  const plan = autosave.value;
  const set = (patch: Partial<LessonPlanContent>) =>
    autosave.update({ ...plan, ...patch });
  const [dialog, setDialog] = useState<"apply" | "save" | "copy" | null>(null);
  const empty = lessonPlanIsEmpty(plan);
  const lessonMinutes = Math.round(
    (Date.parse(lesson.endsAt) - Date.parse(lesson.startsAt)) / 60_000,
  );
  const lessonName =
    lesson.title || t("m04ProgramLessonCode", { code: lesson.code });
  const when = `${format.dateTime(new Date(lesson.startsAt), {
    weekday: "long",
    day: "numeric",
    month: "numeric",
    year: "numeric",
    timeZone: lesson.timezone,
  })} · ${format.dateTime(new Date(lesson.startsAt), {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: lesson.timezone,
  })}–${format.dateTime(new Date(lesson.endsAt), {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: lesson.timezone,
  })}`;

  /** Ghi đè giáo án từ nguồn khác (mẫu/buổi khác) rồi dựng lại form. */
  const overwrite = async (url: string, body: Record<string, unknown>) => {
    if (!(await autosave.flush())) return false;
    const result = await apiRequest(url, {
      body: { ...body, expectedVersion: autosave.version() },
    });
    if (!result.ok) {
      toast.error(errorText(result.code));
      if (result.code === "LESSON_PLAN_STALE") await reload();
      return false;
    }
    await reload();
    return true;
  };

  const print = async () => {
    await autosave.flush();
    const ok = printHtml(
      lessonPlanPrintHtml({
        plan,
        className: `${lesson.classCode} · ${lesson.className}`,
        lessonLabel: `${lesson.code}${lesson.title ? ` · ${lesson.title}` : ""}`,
        dateLabel: when,
        includeTeacherNote: true,
        lang: locale,
        labels: {
          heading: t("m04ProgramPrintHeading"),
          objectives: t("m04ProgramObjectives"),
          steps: t("m04ProgramSteps"),
          content: t("m04ProgramContent"),
          preparation: t("m04ProgramPreparation"),
          studentNotes: t("m04ProgramStudentNotes"),
          teacherNote: t("m04ProgramTeacherNote"),
          minutes: (count) => t("m04ProgramMinutes", { count }),
          total: (count) => t("m04ProgramMinutesTotal", { count }),
        },
      }),
    );
    if (!ok) toast.error(t("m04ProgramPrintBlocked"));
  };

  const menu = (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={t("m04ProgramMenu")}
        render={
          <Button variant="outline" size="icon" className="size-11 shrink-0" />
        }
      >
        <MoreHorizontal />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        {writable ? (
          <>
            <DropdownMenuItem onClick={() => setDialog("apply")}>
              <FileStack />
              {t("m04ProgramUseTemplate")}
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={empty}
              onClick={() => setDialog("save")}
            >
              <Save />
              {t("m04ProgramSaveTemplate")}
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={!copyAvailable}
              onClick={() => setDialog("copy")}
            >
              <Copy />
              {t("m04ProgramCopyFrom")}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
          </>
        ) : null}
        <DropdownMenuItem disabled={empty} onClick={() => void print()}>
          <Printer />
          {t("m04ProgramPrint")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  return (
    <div
      className={cn(
        "grid min-w-0 gap-4",
        embedded ? "[&_button]:min-h-11" : "pb-20 lg:pb-0",
      )}
    >
      <header
        className={cn(
          "flex items-start gap-3",
          embedded ? "justify-end" : cn(card, "p-3 sm:p-4"),
        )}
      >
        {!embedded ? (
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
              <span className="font-mono">{lesson.code}</span>
              {lesson.status === "CANCELLED" ? (
                <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-destructive">
                  {t("m04ProgramCancelled")}
                </span>
              ) : lesson.status === "DRAFT" ? (
                <span className="rounded-full bg-muted px-2 py-0.5">
                  {t("m04ProgramDraftLesson")}
                </span>
              ) : null}
            </p>
            <h2 className="mt-0.5 text-lg leading-snug font-semibold break-words">
              {lessonName}
            </h2>
            <p className="text-sm text-muted-foreground first-letter:uppercase">
              {when}
            </p>
          </div>
        ) : null}
        <div className="flex shrink-0 items-center gap-2">
          {writable ? (
            <span
              className={embedded ? "inline-flex" : "hidden lg:inline-flex"}
            >
              <SaveIndicator
                status={autosave.status}
                onRetry={autosave.retry}
              />
            </span>
          ) : null}
          {!embedded && onStep ? (
            <div className="hidden items-center lg:flex">
              <Button
                variant="ghost"
                size="icon"
                className="size-11"
                aria-label={t("m04ProgramPrevLesson")}
                disabled={!onStep.prev}
                onClick={() => onStep.prev?.()}
              >
                <ChevronLeft />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="size-11"
                aria-label={t("m04ProgramNextLesson")}
                disabled={!onStep.next}
                onClick={() => onStep.next?.()}
              >
                <ChevronRight />
              </Button>
            </div>
          ) : null}
          {menu}
        </div>
      </header>

      {!writable ? (
        <p className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-900 dark:text-amber-200">
          <Lock aria-hidden className="mt-0.5 size-4 shrink-0" />
          {t("m04ProgramReadOnly")}
        </p>
      ) : null}

      {writable && autosave.conflict ? (
        <AutosaveConflictNotice onResolve={autosave.resolve} />
      ) : null}

      {writable ? (
        <div
          onBlur={autosave.onBlur}
          className={cn(
            "grid min-w-0 grid-cols-1 gap-4",
            !embedded && "lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]",
          )}
        >
          <section
            aria-labelledby={`${ids}-plan`}
            className={cn(
              "grid min-w-0 content-start gap-4",
              !embedded && cn(card, "p-4"),
            )}
          >
            <h3 id={`${ids}-plan`} className="sr-only">
              {t("m04ProgramPlanHeading")}
            </h3>
            <Field
              id={`${ids}-title`}
              label={t("m04ProgramTitle")}
              value={plan.title}
              max={L.titleMax}
            >
              <Input
                id={`${ids}-title`}
                value={plan.title}
                maxLength={L.titleMax}
                placeholder={lesson.title ?? t("m04ProgramTitlePlaceholder")}
                className="min-h-11 text-base font-medium"
                onChange={(event) => set({ title: event.target.value })}
              />
            </Field>
            <Field
              id={`${ids}-objectives`}
              icon={Target}
              label={t("m04ProgramObjectives")}
              value={plan.objectives}
              max={L.objectivesMax}
            >
              <Textarea
                id={`${ids}-objectives`}
                value={plan.objectives}
                maxLength={L.objectivesMax}
                rows={3}
                placeholder={t("m04ProgramObjectivesPlaceholder")}
                className="max-h-72"
                onChange={(event) => set({ objectives: event.target.value })}
              />
            </Field>
            <div className="grid gap-1.5">
              <p className="flex items-center gap-1.5 text-sm font-medium">
                <BookOpenCheck
                  aria-hidden
                  className="size-4 text-muted-foreground"
                />
                {t("m04ProgramSteps")}
              </p>
              <PlanStepsEditor
                steps={plan.steps}
                disabled={false}
                lessonMinutes={lessonMinutes}
                onChange={(steps) => set({ steps })}
              />
            </div>
            <Field
              id={`${ids}-content`}
              icon={NotebookText}
              label={t("m04ProgramContent")}
              value={plan.content}
              max={L.contentMax}
            >
              <Textarea
                id={`${ids}-content`}
                value={plan.content}
                maxLength={L.contentMax}
                rows={6}
                placeholder={t("m04ProgramContentPlaceholder")}
                className="max-h-[60vh]"
                onChange={(event) => set({ content: event.target.value })}
              />
            </Field>
          </section>

          <div className="grid min-w-0 content-start gap-4">
            <section
              className={cn("grid min-w-0 gap-4", !embedded && cn(card, "p-4"))}
            >
              <Field
                id={`${ids}-prep`}
                icon={PackageOpen}
                label={t("m04ProgramPreparation")}
                value={plan.preparation}
                max={L.preparationMax}
              >
                <Textarea
                  id={`${ids}-prep`}
                  value={plan.preparation}
                  maxLength={L.preparationMax}
                  rows={3}
                  placeholder={t("m04ProgramPreparationPlaceholder")}
                  className="max-h-72"
                  onChange={(event) => set({ preparation: event.target.value })}
                />
              </Field>
              <Field
                id={`${ids}-student`}
                icon={ClipboardList}
                label={t("m04ProgramStudentNotes")}
                hint={t("m04ProgramStudentNotesHint")}
                value={plan.studentNotes}
                max={L.studentNotesMax}
              >
                <Textarea
                  id={`${ids}-student`}
                  aria-describedby={`${ids}-student-hint`}
                  value={plan.studentNotes}
                  maxLength={L.studentNotesMax}
                  rows={4}
                  placeholder={t("m04ProgramStudentNotesPlaceholder")}
                  className="max-h-80"
                  onChange={(event) =>
                    set({ studentNotes: event.target.value })
                  }
                />
              </Field>
            </section>
            <section
              className={cn(
                "grid min-w-0 gap-2",
                !embedded &&
                  cn(card, "border-dashed bg-muted/30 p-4 dark:bg-muted/10"),
              )}
            >
              <Field
                id={`${ids}-private`}
                icon={Lock}
                label={t("m04ProgramTeacherNote")}
                hint={t("m04ProgramTeacherNoteHint")}
                value={plan.teacherNote}
                max={L.teacherNoteMax}
              >
                <Textarea
                  id={`${ids}-private`}
                  aria-describedby={`${ids}-private-hint`}
                  value={plan.teacherNote}
                  maxLength={L.teacherNoteMax}
                  rows={3}
                  placeholder={t("m04ProgramTeacherNotePlaceholder")}
                  className="max-h-80 bg-background"
                  onChange={(event) => set({ teacherNote: event.target.value })}
                />
              </Field>
            </section>
          </div>
        </div>
      ) : empty ? (
        <MascotNotice
          variant="empty"
          density="compact"
          title={t("m04ProgramNoPlan")}
        />
      ) : (
        <div className="grid gap-4">
          <PlanView plan={plan} />
          {plan.teacherNote.trim() ? (
            <section
              className={cn(
                card,
                "border-dashed bg-muted/30 p-4 dark:bg-muted/10",
              )}
            >
              <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold">
                <Lock aria-hidden className="size-4 text-muted-foreground" />
                {t("m04ProgramTeacherNote")}
              </h3>
              <p className="text-sm break-words whitespace-pre-line">
                {plan.teacherNote}
              </p>
            </section>
          ) : null}
        </div>
      )}

      {!embedded ? (
        <section
          aria-labelledby={`${ids}-materials`}
          className={cn(card, "grid gap-4 p-4")}
        >
          <h3 id={`${ids}-materials`} className="text-base font-semibold">
            {t("m04ProgramMaterials")}
          </h3>
          <LessonDocumentsSection
            lessonId={lesson.id}
            lessonCode={lesson.code}
            editable={writable}
          />
          <div className="flex items-center gap-2 border-t pt-3 text-sm text-muted-foreground">
            <BookOpenCheck aria-hidden className="size-4" />
            {t("m04ProgramHomework")}
            <span className="rounded-full bg-muted px-2 py-0.5 text-xs">
              {t("m04ProgramComing")}
            </span>
          </div>
        </section>
      ) : null}

      {/* Màn hẹp: thanh nổi — trạng thái lưu, buổi trước/sau. Đặt trên menu đáy của cổng. */}
      {!embedded && onStep ? (
        <div className="pointer-events-none fixed inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-30 flex justify-center px-3 md:bottom-4 md:justify-end md:px-6 lg:hidden">
          <div className="pointer-events-auto flex items-center gap-1 rounded-full border bg-background/95 p-1 shadow-lg backdrop-blur">
            <Button
              variant="ghost"
              size="icon"
              className="size-11 rounded-full"
              aria-label={t("m04ProgramPrevLesson")}
              disabled={!onStep.prev}
              onClick={() => onStep.prev?.()}
            >
              <ChevronLeft />
            </Button>
            {/* Luôn có mã buổi (biết đang ở đâu); trạng thái lưu hiện bên dưới khi có. */}
            <span className="flex min-w-28 flex-col items-center px-1 leading-tight">
              <span className="text-sm font-medium tabular-nums">
                {lesson.code}
              </span>
              {writable ? (
                <SaveIndicator
                  status={autosave.status}
                  onRetry={autosave.retry}
                />
              ) : null}
            </span>
            <Button
              variant="ghost"
              size="icon"
              className="size-11 rounded-full"
              aria-label={t("m04ProgramNextLesson")}
              disabled={!onStep.next}
              onClick={() => onStep.next?.()}
            >
              <ChevronRight />
            </Button>
          </div>
        </div>
      ) : null}

      {writable ? (
        <>
          <ApplyTemplateDialog
            open={dialog === "apply"}
            onOpenChange={(open) => setDialog(open ? "apply" : null)}
            replacing={!empty}
            onApply={async (template) => {
              const ok = await overwrite(`${base}/template`, {
                templateId: template.id,
              });
              if (ok)
                toast.success(
                  t("m04ProgramTemplateApplied", { name: template.name }),
                );
              return ok;
            }}
          />
          {dialog === "save" ? (
            <SaveTemplateDialog
              open
              onOpenChange={(open) => setDialog(open ? "save" : null)}
              lessonId={lesson.id}
              defaultName={plan.title.trim() || lessonName}
              beforeSave={autosave.flush}
            />
          ) : null}
          <CopyFromLessonDialog
            open={dialog === "copy"}
            onOpenChange={(open) => setDialog(open ? "copy" : null)}
            lessons={lessons}
            currentId={lesson.id}
            replacing={!empty}
            onCopy={async (source) => {
              const ok = await overwrite(`${base}/copy`, {
                fromLessonId: source.id,
              });
              if (ok)
                toast.success(
                  t("m04ProgramCopied", {
                    code: source.code,
                  }),
                );
              return ok;
            }}
          />
        </>
      ) : null}
    </div>
  );
}

/** Nhãn + bộ đếm ký tự (hiện khi gần chạm trần). */
function Field({
  id,
  label,
  hint,
  icon: Icon,
  value,
  max,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  icon?: React.ComponentType<{ className?: string }>;
  value: string;
  max: number;
  children: React.ReactNode;
}) {
  const near = value.length >= max * 0.8;
  return (
    <div className="grid gap-1.5">
      <div className="flex items-end justify-between gap-2">
        {/* Gợi ý nằm ngoài label (`aria-describedby`): tên ô chỉ là nhãn. */}
        <div className="grid gap-0.5">
          <label
            htmlFor={id}
            className="flex items-center gap-1.5 text-sm font-medium"
          >
            {Icon ? (
              <Icon aria-hidden className="size-4 text-muted-foreground" />
            ) : null}
            {label}
          </label>
          {hint ? (
            <span id={`${id}-hint`} className="text-xs text-muted-foreground">
              {hint}
            </span>
          ) : null}
        </div>
        {near ? (
          <span
            className={cn(
              "shrink-0 text-xs tabular-nums",
              value.length >= max
                ? "text-destructive"
                : "text-amber-700 dark:text-amber-300",
            )}
          >
            {value.length}/{max}
          </span>
        ) : null}
      </div>
      {children}
    </div>
  );
}

/** Trạng thái tự lưu: Đang lưu… / Đã lưu / Lỗi. */
export function SaveIndicator({
  status,
  onRetry,
}: {
  status: SaveStatus | null;
  /** Lỗi mạng/máy chủ: chạm để gửi lại. */
  onRetry?: () => void;
}) {
  const t = useTranslations();
  if (!status) return null;
  const view = {
    // Đang gõ: chưa gửi gì, chỉ báo sẽ tự lưu khi dừng tay.
    pending: { icon: PencilLine, text: "m04ProgramEditing", spin: false },
    saving: { icon: Loader2, text: "m04ProgramSaving", spin: true },
    saved: { icon: Check, text: "m04ProgramSaved", spin: false },
    error: { icon: AlertCircle, text: "m04ProgramSaveError", spin: false },
    conflict: {
      icon: AlertCircle,
      text: "autosaveConflictStatus",
      spin: false,
    },
  }[status];
  if (status === "error" && onRetry)
    return (
      <button
        type="button"
        onClick={onRetry}
        className="inline-flex min-h-6 items-center gap-1 text-xs whitespace-nowrap text-destructive underline-offset-2 hover:underline"
      >
        <AlertCircle aria-hidden className="size-3.5" />
        <span role="status">{t("m04ProgramSaveError")}</span>
        <span aria-hidden>·</span>
        {t("autosaveRetry")}
      </button>
    );
  return (
    <span
      role="status"
      className={cn(
        "inline-flex items-center gap-1 text-xs whitespace-nowrap",
        status === "error"
          ? "text-destructive"
          : status === "conflict"
            ? "text-amber-700 dark:text-amber-300"
            : status === "saved"
              ? "text-emerald-700 dark:text-emerald-400"
              : "text-muted-foreground",
      )}
    >
      <view.icon
        aria-hidden
        className={cn("size-3.5", view.spin && "animate-spin")}
      />
      {t(view.text as "m04ProgramSaving")}
    </span>
  );
}
