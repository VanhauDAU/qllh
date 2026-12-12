"use client";
import { useEffect, useId, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import {
  BookOpenCheck,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Copy,
  Eye,
  FileStack,
  Lock,
  MoreHorizontal,
  NotebookText,
  PackageOpen,
  Printer,
  Save,
  Target,
} from "lucide-react";
import {
  LESSON_PLAN_LIMITS as L,
  lessonPlanIsEmpty,
  programPublicContent,
  programPublicIsEmpty,
  programReleaseDueAt,
  sameProgramPublicContent,
  type LessonPlanContent,
  type ProgramPublicContent,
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
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@qllh/ui/components/tabs";
import { Textarea } from "@qllh/ui/components/textarea";
import { cn } from "@qllh/ui/lib/utils";
import { MascotNotice } from "@/features/mascot";
import { apiRequest, useErrorText } from "@/lib/api-client";
import { apiQueryKey, useApiQuery } from "@/lib/api-query";
import { useLiveRefresh } from "@/features/realtime/use-live-refresh";
import { LessonAssignmentsSection } from "@/features/m05/assignments/lesson-assignments-section";
import { LessonDocumentsSection } from "../library/lesson-documents";
import {
  ApplyTemplateDialog,
  CopyFromLessonDialog,
  SaveTemplateDialog,
} from "./plan-dialogs";
import { PlanStepsEditor } from "./plan-steps";
import { card, InternalPlanView, PublicContentPreview } from "./plan-view";
import { lessonPlanPrintHtml, printHtml } from "./print-plan";
import { HistoryPanel } from "./publication/history-panel";
import {
  PublicationBar,
  PublicationCta,
  type PublicationFacts,
} from "./publication/publication-bar";
import {
  ReleaseDialog,
  type ReleaseKind,
  type ReleaseRequest,
} from "./publication/release-dialog";
import type { TimingMode } from "./publication/timing-fields";
import { SaveIndicator } from "./save-indicator";
import type { LessonPlanData, ProgramLesson, ProgramPolicy } from "./types";
import { AutosaveConflictNotice } from "@/components/autosave-conflict-notice";
import { useVersionedAutosave } from "@/lib/autosave/use-versioned-autosave";

type Plan = LessonPlanData["plan"];
type FlushRef = { current: (() => Promise<boolean>) | null };
/** Chưa tải được cài đặt của lớp (soạn nhúng ở trang dạy): không gợi ý mốc. */
const MANUAL_POLICY: ProgramPolicy = {
  defaultMode: "MANUAL",
  defaultOffsetMinutes: null,
  version: 0,
};
const VIEWS = ["edit", "student", "history"] as const;
type View = (typeof VIEWS)[number];
const viewLabel = {
  edit: "m04PubTabEdit",
  student: "m04PubTabStudent",
  history: "m04PubTabHistory",
} as const;
/** Nhãn ngắn cho điện thoại, để ba tab vừa một hàng không bị cắt chữ. */
const viewShort = {
  edit: "m04PubTabEdit",
  student: "m04PubTabStudentShort",
  history: "m04PubTabHistoryShort",
} as const;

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
  policy = MANUAL_POLICY,
  flushRef,
  onChanged,
  onStep,
  readOnly = false,
  embedded = false,
  copyAvailable = true,
  onUnsynced,
}: {
  lessonId: string;
  policy?: ProgramPolicy;
  /** Nơi dùng gọi để lưu nốt phần đang gõ (trước khi công bố hàng loạt). */
  flushRef?: FlushRef;
  /** Nhúng trong trang dạy (ADR 0014): chỉ trạng thái công bố và các ô soạn. */
  embedded?: boolean;
  copyAvailable?: boolean;
  onUnsynced?: (unsynced: boolean) => void;
  /** Tab chỉ đọc (lớp lưu trữ): khóa cả khi server cho ghi. */
  readOnly?: boolean;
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
      policy={policy}
      flushRef={flushRef}
      reload={reload}
      refetch={() => query.refetch()}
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
  policy,
  flushRef,
  reload,
  refetch,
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
  policy: ProgramPolicy;
  flushRef?: FlushRef;
  /** Tải lại và dựng lại form. */
  reload: () => Promise<void>;
  /** Tải lại trạng thái công bố, giữ nguyên form. */
  refetch: () => Promise<unknown>;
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
  const plan = autosave.value;
  const set = (patch: Partial<LessonPlanContent>) =>
    autosave.update({ ...plan, ...patch });
  const [dialog, setDialog] = useState<"apply" | "save" | "copy" | null>(null);
  const queryClient = useQueryClient();
  const [view, setView] = useState<View>("edit");
  const [release, setRelease] = useState<ReleaseRequest | null>(null);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const unsynced =
    autosave.saving || autosave.conflict || autosave.status === "error";
  useEffect(() => {
    onUnsynced?.(unsynced);
  }, [onUnsynced, unsynced]);
  useEffect(() => () => onUnsynced?.(false), [onUnsynced]);
  useEffect(() => {
    if (!flushRef) return;
    flushRef.current = autosave.flush;
    return () => {
      flushRef.current = null;
    };
  }, [autosave.flush, flushRef]);

  // Trạng thái công bố tính từ chữ đang gõ: sửa phần nội bộ không làm hiện
  // "có sửa đổi chưa công bố" (6.3).
  const { publication } = data;
  const { currentContent, pendingContent } = publication;
  const facts: PublicationFacts = {
    lesson,
    publication,
    changed:
      currentContent !== null &&
      !sameProgramPublicContent(plan, currentContent),
    pendingDiffers:
      pendingContent !== null &&
      !sameProgramPublicContent(plan, pendingContent),
    block:
      data.publishBlock ??
      (programPublicIsEmpty(plan) ? "EMPTY_PUBLIC_CONTENT" : null),
  };
  const openRelease = (kind: ReleaseKind, mode?: TimingMode) =>
    setRelease({
      kind,
      lessonIds: [lesson.id],
      timing: releaseTiming(kind, mode, data, policy),
    });
  const toggleSchedule = () => {
    setScheduleOpen((open) => !open);
    document
      .getElementById(`${ids}-bar`)
      ?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  };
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

  /** `student`: đúng bản đã công bố, không có phần nội bộ. */
  const print = async (student: ProgramPublicContent | null) => {
    if (!student) await autosave.flush();
    const ok = printHtml(
      lessonPlanPrintHtml({
        plan: student
          ? { ...programPublicContent(student), steps: [], teacherNote: "" }
          : plan,
        className: `${lesson.classCode} · ${lesson.className}`,
        lessonLabel: `${lesson.code}${lesson.title ? ` · ${lesson.title}` : ""}`,
        dateLabel: when,
        includeTeacherNote: !student,
        lang: locale,
        labels: {
          heading: t(
            student ? "m04PubPrintStudentHeading" : "m04ProgramPrintHeading",
          ),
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
        <DropdownMenuItem disabled={empty} onClick={() => void print(null)}>
          <Printer />
          {t("m04PubPrintInternal")}
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={!currentContent}
          onClick={() => void print(currentContent)}
        >
          <Printer />
          {t("m04PubPrintStudent")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const fields = writable ? (
    <div
      onBlur={autosave.onBlur}
      className={cn(
        "grid grid-cols-1 items-start gap-4",
        !embedded && "xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]",
      )}
    >
      <PlanGroup
        id={`${ids}-public`}
        icon={Eye}
        title={t("m04PubBarTitle")}
        hint={t("m04PubGroupPublicHint")}
      >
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
        <Field
          id={`${ids}-student`}
          icon={ClipboardList}
          label={t("m04ProgramStudentNotes")}
          value={plan.studentNotes}
          max={L.studentNotesMax}
        >
          <Textarea
            id={`${ids}-student`}
            value={plan.studentNotes}
            maxLength={L.studentNotesMax}
            rows={4}
            placeholder={t("m04ProgramStudentNotesPlaceholder")}
            className="max-h-80"
            onChange={(event) => set({ studentNotes: event.target.value })}
          />
        </Field>
      </PlanGroup>
      <PlanGroup
        id={`${ids}-internal`}
        icon={Lock}
        title={t("m04PubGroupInternal")}
        hint={t("m04PubGroupInternalHint")}
      >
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
          id={`${ids}-private`}
          icon={Lock}
          label={t("m04ProgramTeacherNote")}
          value={plan.teacherNote}
          max={L.teacherNoteMax}
        >
          <Textarea
            id={`${ids}-private`}
            value={plan.teacherNote}
            maxLength={L.teacherNoteMax}
            rows={3}
            placeholder={t("m04ProgramTeacherNotePlaceholder")}
            className="max-h-80"
            onChange={(event) => set({ teacherNote: event.target.value })}
          />
        </Field>
      </PlanGroup>
    </div>
  ) : empty ? (
    <MascotNotice
      variant="empty"
      density="compact"
      title={t("m04ProgramNoPlan")}
    />
  ) : (
    <>
      <section className={cn(card, "p-4")}>
        <PublicContentPreview content={plan} />
      </section>
      <InternalPlanView plan={plan} />
    </>
  );

  return (
    <div
      className={cn(
        "grid min-w-0 grid-cols-1 gap-4",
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
              {plan.title.trim() || lessonName}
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

      <div id={`${ids}-bar`}>
        <PublicationBar
          facts={facts}
          scheduleOpen={scheduleOpen}
          scheduleId={`${ids}-schedule`}
          blockId={`${ids}-block`}
          onToggleSchedule={toggleSchedule}
          onRelease={openRelease}
        />
      </div>

      {embedded ? (
        fields
      ) : (
        <Tabs value={view} onValueChange={(next) => setView(next as View)}>
          <TabsList className="w-full group-data-[orientation=horizontal]/tabs:h-11 sm:w-fit">
            {VIEWS.map((key) => (
              <TabsTrigger
                key={key}
                value={key}
                className="px-2 text-muted-foreground sm:flex-none sm:px-4"
              >
                <span className="sm:hidden">{t(viewShort[key])}</span>
                <span className="max-sm:hidden">{t(viewLabel[key])}</span>
              </TabsTrigger>
            ))}
          </TabsList>
          <TabsContent value="edit" className="grid grid-cols-1 gap-4 pt-2">
            {fields}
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
              <p className="text-xs text-muted-foreground">
                {t("m04PubDocumentsNote")}
              </p>
              <LessonAssignmentsSection
                classId={lesson.classId}
                lessonId={lesson.id}
                lessonCode={lesson.code}
                editable={writable}
              />
            </section>
          </TabsContent>
          <TabsContent value="student" className="pt-2">
            <StudentView
              draft={plan}
              published={currentContent}
              hidden={publication.visibility === "HIDDEN"}
            />
          </TabsContent>
          <TabsContent value="history" className="pt-2">
            <HistoryPanel
              url={`${base}/publications`}
              timezone={lesson.timezone}
            />
          </TabsContent>
        </Tabs>
      )}

      {/* Màn hẹp: thanh nổi — buổi trước/sau, trạng thái lưu, nút công bố. Đặt trên menu đáy của cổng. */}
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
            <span className="flex min-w-20 flex-col items-center px-1 leading-tight">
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
            <PublicationCta
              compact
              facts={facts}
              scheduleOpen={scheduleOpen}
              scheduleId={`${ids}-schedule`}
              describedBy={`${ids}-block`}
              onToggleSchedule={toggleSchedule}
              onRelease={openRelease}
            />
          </div>
        </div>
      ) : null}

      {release ? (
        <ReleaseDialog
          classId={lesson.classId}
          timezone={lesson.timezone}
          policy={policy}
          request={release}
          subtitle={`${lesson.code} · ${plan.title.trim() || lessonName}`}
          loadItems={async () => {
            if (!(await autosave.flush())) return null;
            const latest = await apiRequest<LessonPlanData>(base);
            return latest.ok
              ? [
                  {
                    lessonId: lesson.id,
                    expectedDraftVersion: latest.data.plan.version,
                    expectedPublicationVersion: latest.data.publication.version,
                    expectedLessonVersion: latest.data.lesson.version,
                  },
                ]
              : null;
          }}
          onClose={() => setRelease(null)}
          onDone={() => {
            setScheduleOpen(false);
            void refetch();
            void onSaved();
            void queryClient.invalidateQueries({
              queryKey: apiQueryKey(`${base}/publications`),
            });
          }}
        />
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

/**
 * Thời điểm chọn sẵn khi mở hộp công bố: đổi lịch thì theo lịch đang có; công
 * bố thì theo cài đặt của lớp, trừ khi mốc đó đã qua thì chọn "ngay".
 */
function releaseTiming(
  kind: ReleaseKind,
  mode: TimingMode | undefined,
  { lesson, publication: { pending } }: LessonPlanData,
  policy: ProgramPolicy,
): ReleaseRequest["timing"] {
  if (mode) return { mode };
  if (kind === "RESCHEDULE" && pending) {
    if (pending.mode !== "FIXED_TIME" || !pending.dueAt)
      return { mode: pending.mode, offset: pending.offsetMinutes ?? undefined };
    const due = new Date(pending.dueAt);
    const part = (options: Intl.DateTimeFormatOptions) =>
      new Intl.DateTimeFormat("en-CA", {
        ...options,
        timeZone: lesson.timezone,
      }).format(due);
    return {
      mode: "FIXED_TIME",
      date: part({ year: "numeric", month: "2-digit", day: "2-digit" }),
      time: part({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" }),
    };
  }
  if (kind !== "PUBLISH" || policy.defaultMode === "MANUAL") return undefined;
  const due = programReleaseDueAt(
    { mode: policy.defaultMode, offsetMinutes: policy.defaultOffsetMinutes },
    { startsAt: new Date(lesson.startsAt), status: lesson.status },
  );
  return due && due.getTime() <= Date.now() ? { mode: "NOW" } : undefined;
}

/** Nhóm trường có nhãn ai xem được: mắt = học viên, khóa = chỉ giáo viên. */
function PlanGroup({
  id,
  icon: Icon,
  title,
  hint,
  children,
}: {
  id: string;
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  hint: string;
  children: React.ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      aria-describedby={`${id}-hint`}
      className={cn(card, "grid min-w-0 content-start")}
    >
      <header className="grid gap-0.5 border-b px-4 py-3">
        <h3 id={id} className="flex items-center gap-2 text-base font-semibold">
          <Icon aria-hidden className="size-4 text-muted-foreground" />
          {title}
        </h3>
        <p id={`${id}-hint`} className="text-sm text-muted-foreground">
          {hint}
        </p>
      </header>
      <div className="grid min-w-0 gap-4 p-4">{children}</div>
    </section>
  );
}

/** Giáo viên xem đúng những gì học viên thấy: bản đã công bố hoặc bản soạn. */
function StudentView({
  draft,
  published,
  hidden,
}: {
  draft: ProgramPublicContent;
  published: ProgramPublicContent | null;
  hidden: boolean;
}) {
  const t = useTranslations();
  const [choice, setChoice] = useState<"published" | "draft">("published");
  const current = published ? choice : "draft";
  return (
    <section className={cn(card, "grid gap-4 p-4")}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        {published ? (
          <div
            role="group"
            aria-label={t("m04PubViewMode")}
            className="flex rounded-lg bg-muted p-0.5"
          >
            {(["published", "draft"] as const).map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={current === key}
                onClick={() => setChoice(key)}
                className={cn(
                  "min-h-9 rounded-md px-3 text-sm font-medium text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:min-h-11",
                  current === key &&
                    "bg-background text-foreground shadow-xs dark:bg-card",
                )}
              >
                {t(
                  key === "published"
                    ? "m04PubViewPublished"
                    : "m04PubViewDraft",
                )}
              </button>
            ))}
          </div>
        ) : (
          <h3 className="text-sm font-semibold">{t("m04PubViewDraft")}</h3>
        )}
        {current === "draft" ? (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-dashed px-2.5 py-1 text-xs text-muted-foreground">
            <Lock aria-hidden className="size-3.5" />
            {t("m04PubTeacherOnly")}
          </span>
        ) : hidden ? (
          <span className="text-sm text-muted-foreground">
            {t("m04PubViewHiddenNote")}
          </span>
        ) : null}
      </div>
      <PublicContentPreview
        content={current === "draft" ? draft : published!}
      />
    </section>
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
