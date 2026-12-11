"use client";
import { useId, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import {
  ArrowRight,
  BookMarked,
  CalendarDays,
  Lock,
  NotebookPen,
} from "lucide-react";
import { LESSON_PLAN_LIMITS as L } from "@qllh/domain/client";
import { Button, buttonVariants } from "@qllh/ui/components/button";
import { Skeleton } from "@qllh/ui/components/skeleton";
import { Textarea } from "@qllh/ui/components/textarea";
import { cn } from "@qllh/ui/lib/utils";
import { MascotNotice } from "@/features/mascot";
import { useQueryNavigate } from "@/features/portals/shared/query-link";
import { apiRequest, useErrorText } from "@/lib/api-client";
import { useApiQuery } from "@/lib/api-query";
import { useLiveRefresh } from "@/features/realtime/use-live-refresh";
import type { ClassTabProps } from "@/features/m03/shared/coming";
import { ClassDocumentsTab } from "../library/class-documents-tab";
import { LessonPlanPanel, SaveIndicator } from "./lesson-plan-editor";
import { programHref } from "./links";
import { card } from "./plan-view";
import { OVERVIEW, ProgramNav } from "./program-nav";
import type { Program } from "./types";
import { AutosaveConflictNotice } from "@/components/autosave-conflict-notice";
import { useVersionedAutosave } from "@/lib/autosave/use-versioned-autosave";

/**
 * Tab Chương trình của lớp (ADR 0013 đợt 3) — nơi DUY NHẤT soạn giáo án.
 * Cột trái: "Tổng quát" + các buổi; bên phải: tổng quan lớp và tài liệu của
 * lớp, hoặc giáo án của buổi đang chọn. URL: `?tab=chuong-trinh&buoi=<id>`.
 * Tab Tài liệu cũ gộp vào đây (Q09).
 */
export function ClassProgramTab({ classId, readOnly }: ClassTabProps) {
  const t = useTranslations();
  const errorText = useErrorText();
  const navigate = useQueryNavigate();
  const params = useSearchParams();
  const program = useApiQuery<Program>(
    `/api/m04/classes/${encodeURIComponent(classId)}/program`,
  );
  // Giáo án/tổng quan lớp hoặc lịch buổi vừa đổi ở nơi khác: làm mới danh sách buổi và tổng
  // quan (form đang soạn dở không bị ghi đè — xem `useVersionedAutosave`).
  useLiveRefresh(["program", "schedule"], () => program.refetch());
  const data = program.data ?? null;
  if (!data && program.error)
    return (
      <MascotNotice
        variant="error"
        title={errorText(program.error.code)}
        action={
          <Button className="min-h-11" onClick={() => void program.refetch()}>
            {t("retry")}
          </Button>
        }
      />
    );
  if (!data)
    return (
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[16rem_minmax(0,1fr)]">
        <Skeleton className="h-12 rounded-xl lg:h-96" />
        <Skeleton className="h-96 rounded-xl" />
      </div>
    );

  const requested = params.get("buoi") ?? OVERVIEW;
  const selected = data.lessons.some((lesson) => lesson.id === requested)
    ? requested
    : OVERVIEW;
  const select = (id: string) =>
    navigate(programHref(classId, id || undefined), { replace: true });
  const index = data.lessons.findIndex((lesson) => lesson.id === selected);
  const prev = index > 0 ? data.lessons[index - 1]! : null;
  const next = index >= 0 ? (data.lessons[index + 1] ?? null) : null;
  const live = data.lessons.filter((lesson) => lesson.status !== "CANCELLED");
  const filled = live.filter((lesson) => lesson.plan).length;

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[16rem_minmax(0,1fr)]">
      <ProgramNav
        items={data.lessons.map((lesson) => ({
          id: lesson.id,
          code: lesson.code,
          title: lesson.plan?.title || lesson.title,
          startsAt: lesson.startsAt,
          timezone: lesson.timezone,
          filled: Boolean(lesson.plan),
          cancelled: lesson.status === "CANCELLED",
          draft: lesson.status === "DRAFT",
          documentCount: lesson.documentCount,
        }))}
        selected={selected}
        onSelect={select}
        overviewHint={t("m04ProgramOverviewHint")}
      />
      <div className="min-w-0">
        {selected === OVERVIEW ? (
          <ProgramOverview
            classId={classId}
            program={data}
            readOnly={readOnly || !data.class.writable}
            documentsReadOnly={readOnly || data.class.status !== "ACTIVE"}
            filled={filled}
            total={live.length}
            reload={() => program.refetch()}
            onOpenLesson={select}
          />
        ) : (
          <LessonPlanPanel
            key={selected}
            lessonId={selected}
            lessons={data.lessons}
            readOnly={readOnly}
            onChanged={() => program.refetch()}
            onStep={{
              prev: prev ? () => select(prev.id) : null,
              next: next ? () => select(next.id) : null,
            }}
          />
        )}
      </div>
    </div>
  );
}

/** "Tổng quát": tổng quan chương trình (tự lưu), tiến độ soạn, tài liệu của lớp. */
function ProgramOverview({
  classId,
  program,
  readOnly,
  documentsReadOnly,
  filled,
  total,
  reload,
  onOpenLesson,
}: {
  classId: string;
  program: Program;
  readOnly: boolean;
  documentsReadOnly: boolean;
  filled: number;
  total: number;
  reload: () => Promise<unknown>;
  onOpenLesson: (id: string) => void;
}) {
  const t = useTranslations();
  const format = useFormatter();
  // Buổi gần nhất chưa diễn ra mà chưa có giáo án: gợi ý soạn tiếp.
  const [now] = useState(() => Date.now());
  const nextToPlan = program.lessons.find(
    (lesson) =>
      lesson.status !== "CANCELLED" &&
      !lesson.plan &&
      Date.parse(lesson.endsAt) > now,
  );
  const ratio = total ? filled / total : 0;

  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <SyllabusEditor
          classId={classId}
          program={program}
          readOnly={readOnly}
          reload={reload}
        />
        <section className={cn(card, "grid content-start gap-3 p-4")}>
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <NotebookPen aria-hidden className="size-4 text-muted-foreground" />
            {t("m04ProgramProgress")}
          </h3>
          {total ? (
            <>
              <p className="text-2xl font-semibold tabular-nums">
                {filled}
                <span className="text-base font-normal text-muted-foreground">
                  /{total}
                </span>
              </p>
              <span className="h-2 overflow-hidden rounded-full bg-muted">
                <span
                  className="block h-full rounded-full bg-emerald-500 transition-[width]"
                  style={{ width: `${ratio * 100}%` }}
                />
              </span>
              <p className="text-sm text-muted-foreground">
                {t("m04ProgramProgressHint", { filled, total })}
              </p>
              {nextToPlan && !readOnly ? (
                <Button
                  variant="outline"
                  className="min-h-11 justify-between"
                  onClick={() => onOpenLesson(nextToPlan.id)}
                >
                  <span className="truncate">
                    {t("m04ProgramPlanNext", {
                      code: nextToPlan.code,
                      date: format.dateTime(new Date(nextToPlan.startsAt), {
                        weekday: "short",
                        day: "numeric",
                        month: "numeric",
                        timeZone: nextToPlan.timezone,
                      }),
                    })}
                  </span>
                  <ArrowRight aria-hidden />
                </Button>
              ) : null}
            </>
          ) : (
            <>
              <p className="text-sm text-muted-foreground">
                {t("m04ProgramNoLessons")}
              </p>
              <Link
                href={`/giaovien/lop-hoc/${encodeURIComponent(classId)}?tab=lich-hoc`}
                className={cn(
                  buttonVariants({ variant: "outline" }),
                  "min-h-11",
                )}
              >
                <CalendarDays aria-hidden />
                {t("m04ProgramOpenSchedule")}
              </Link>
            </>
          )}
        </section>
      </div>
      <ClassDocumentsTab classId={classId} readOnly={documentsReadOnly} />
    </div>
  );
}

function SyllabusEditor({
  classId,
  program,
  readOnly,
  reload,
}: {
  classId: string;
  program: Program;
  readOnly: boolean;
  reload: () => Promise<unknown>;
}) {
  const t = useTranslations();
  const id = useId();
  return (
    <SyllabusForm
      id={id}
      classId={classId}
      overview={program.syllabus.overview}
      version={program.syllabus.version}
      readOnly={readOnly}
      onSaved={() => void reload()}
      label={t("m04ProgramSyllabus")}
    />
  );
}

function SyllabusForm({
  id,
  classId,
  overview,
  version,
  readOnly,
  onSaved,
  label,
}: {
  id: string;
  classId: string;
  overview: string;
  version: number;
  readOnly: boolean;
  onSaved: () => void;
  label: string;
}) {
  const t = useTranslations();
  const autosave = useVersionedAutosave<string>({
    initial: overview,
    version,
    save: (value, expectedVersion) =>
      apiRequest<{ version: number }>(
        `/api/m04/classes/${encodeURIComponent(classId)}/syllabus`,
        { method: "PUT", body: { overview: value, expectedVersion } },
      ),
    staleCode: "SYLLABUS_STALE",
    // Xung đột: giữ bản đang soạn, lấy bản server mới nhất để giáo viên chọn.
    fetchLatest: async () => {
      const latest = await apiRequest<Program>(
        `/api/m04/classes/${encodeURIComponent(classId)}/program`,
      );
      return latest.ok
        ? {
            value: latest.data.syllabus.overview,
            version: latest.data.syllabus.version,
          }
        : null;
    },
    backupKey: readOnly ? undefined : `syllabus:${classId}`,
    onSaved,
    remote: { value: overview, version },
  });
  const value = autosave.value;
  return (
    <section className={cn(card, "grid content-start gap-2 p-4")}>
      <div className="flex items-center justify-between gap-2">
        <label
          htmlFor={id}
          className="flex items-center gap-2 text-sm font-semibold"
        >
          <BookMarked aria-hidden className="size-4 text-muted-foreground" />
          {label}
        </label>
        {readOnly ? (
          <Lock aria-hidden className="size-4 text-muted-foreground" />
        ) : (
          <SaveIndicator status={autosave.status} onRetry={autosave.retry} />
        )}
      </div>
      {!readOnly && autosave.conflict ? (
        <AutosaveConflictNotice onResolve={autosave.resolve} />
      ) : null}
      <p className="text-xs text-muted-foreground">
        {t("m04ProgramSyllabusHint")}
      </p>
      {readOnly ? (
        value.trim() ? (
          <p id={id} className="text-sm break-words whitespace-pre-line">
            {value}
          </p>
        ) : (
          <p id={id} className="text-sm text-muted-foreground">
            {t("m04ProgramSyllabusEmpty")}
          </p>
        )
      ) : (
        <>
          <Textarea
            id={id}
            value={value}
            maxLength={L.syllabusMax}
            rows={6}
            placeholder={t("m04ProgramSyllabusPlaceholder")}
            className="max-h-[60vh]"
            onChange={(event) => autosave.update(event.target.value)}
            onBlur={autosave.onBlur}
          />
          {value.length >= L.syllabusMax * 0.8 ? (
            <span className="justify-self-end text-xs text-amber-700 tabular-nums dark:text-amber-300">
              {value.length}/{L.syllabusMax}
            </span>
          ) : null}
        </>
      )}
    </section>
  );
}
