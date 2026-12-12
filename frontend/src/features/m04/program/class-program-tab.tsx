"use client";
import { useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import {
  ArrowRight,
  CalendarDays,
  CircleHelp,
  SlidersHorizontal,
} from "lucide-react";
import { Button, buttonVariants } from "@qllh/ui/components/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@qllh/ui/components/popover";
import { Skeleton } from "@qllh/ui/components/skeleton";
import { cn } from "@qllh/ui/lib/utils";
import { MascotNotice } from "@/features/mascot";
import type { ClassTabProps } from "@/features/m03/shared/coming";
import { useQueryNavigate } from "@/features/portals/shared/query-link";
import { useLiveRefresh } from "@/features/realtime/use-live-refresh";
import { apiRequest, useErrorText } from "@/lib/api-client";
import { useApiQuery } from "@/lib/api-query";
import { ClassDocumentsTab } from "../library/class-documents-tab";
import { LessonPlanPanel } from "./lesson-plan-editor";
import { programHref } from "./links";
import { card } from "./plan-view";
import { OVERVIEW, ProgramList } from "./program-list";
import { programCounts } from "./publication/lesson-state";
import { PolicyDialog } from "./publication/policy-dialog";
import {
  ReleaseDialog,
  type ReleaseRequest,
} from "./publication/release-dialog";
import { SyllabusCard } from "./publication/syllabus-card";
import type { Program } from "./types";

const layout =
  "grid grid-cols-1 gap-4 lg:grid-cols-[17rem_minmax(0,1fr)] xl:grid-cols-[19rem_minmax(0,1fr)]";

/**
 * Tab Chương trình của lớp (ADR 0013, ADR 0015) — nơi DUY NHẤT soạn giáo án và
 * công bố nội dung cho học viên. Cột trái: "Tổng quát" + các buổi kèm trạng
 * thái công bố; bên phải: tổng quan lớp, hoặc giáo án của buổi đang chọn.
 * URL: `?tab=chuong-trinh&buoi=<id>`.
 */
export function ClassProgramTab({ classId, readOnly }: ClassTabProps) {
  const t = useTranslations();
  const errorText = useErrorText();
  const navigate = useQueryNavigate();
  const params = useSearchParams();
  const url = `/api/m04/classes/${encodeURIComponent(classId)}/program`;
  const program = useApiQuery<Program>(url);
  const [picked, setPicked] = useState<ReadonlySet<string> | null>(null);
  const [bulk, setBulk] = useState<ReleaseRequest | null>(null);
  const [settings, setSettings] = useState(false);
  /** Lưu nốt phần đang gõ của buổi đang mở trước khi xem trước hàng loạt. */
  const flushRef = useRef<(() => Promise<boolean>) | null>(null);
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
      <div className={layout} aria-busy>
        <Skeleton className="h-12 rounded-xl lg:h-96" />
        <Skeleton className="h-96 rounded-xl" />
      </div>
    );

  const requested = params.get("buoi") ?? OVERVIEW;
  const index = data.lessons.findIndex((lesson) => lesson.id === requested);
  const selected = index >= 0 ? requested : OVERVIEW;
  const select = (id: string) =>
    navigate(programHref(classId, id || undefined), { replace: true });
  const prev = index > 0 ? data.lessons[index - 1]! : null;
  const next = index >= 0 ? (data.lessons[index + 1] ?? null) : null;
  const reload = () => program.refetch();

  return (
    <div className={layout}>
      <ProgramList
        program={data}
        selected={selected}
        onSelect={select}
        picked={picked}
        onPick={setPicked}
        onBulk={setBulk}
      />
      <div className="min-w-0">
        {selected === OVERVIEW ? (
          <ProgramOverview
            classId={classId}
            program={data}
            readOnly={readOnly || !data.class.writable}
            documentsReadOnly={readOnly || data.class.status !== "ACTIVE"}
            reload={reload}
            onSettings={() => setSettings(true)}
            onOpenLesson={select}
          />
        ) : (
          <LessonPlanPanel
            key={selected}
            lessonId={selected}
            lessons={data.lessons}
            policy={data.policy}
            readOnly={readOnly}
            flushRef={flushRef}
            onChanged={reload}
            onStep={{
              prev: prev ? () => select(prev.id) : null,
              next: next ? () => select(next.id) : null,
            }}
          />
        )}
      </div>
      {settings ? (
        <PolicyDialog
          classId={classId}
          policy={data.policy}
          onClose={() => setSettings(false)}
          onSaved={reload}
        />
      ) : null}
      {bulk ? (
        <ReleaseDialog
          classId={classId}
          timezone={data.class.timezone}
          policy={data.policy}
          request={bulk}
          subtitle=""
          loadItems={async (ids) => {
            if (flushRef.current && !(await flushRef.current())) return null;
            const latest = await apiRequest<Program>(url);
            if (!latest.ok) return null;
            const byId = new Map(
              latest.data.lessons.map((lesson) => [lesson.id, lesson]),
            );
            return ids.flatMap((id) => {
              const lesson = byId.get(id);
              return lesson
                ? [
                    {
                      lessonId: id,
                      expectedDraftVersion: lesson.planVersion,
                      expectedPublicationVersion: lesson.publication.version,
                      expectedLessonVersion: lesson.version,
                    },
                  ]
                : [];
            });
          }}
          onExclude={(removed) =>
            setPicked(
              (value) =>
                new Set(
                  [...(value ?? [])].filter((id) => !removed.includes(id)),
                ),
            )
          }
          onClose={() => setBulk(null)}
          onDone={() => {
            setPicked(null);
            void reload();
          }}
        />
      ) : null}
    </div>
  );
}

/** "Tổng quát": số liệu công bố, tổng quan lớp, tài liệu của lớp. */
function ProgramOverview({
  classId,
  program,
  readOnly,
  documentsReadOnly,
  reload,
  onSettings,
  onOpenLesson,
}: {
  classId: string;
  program: Program;
  readOnly: boolean;
  documentsReadOnly: boolean;
  reload: () => Promise<unknown>;
  onSettings: () => void;
  onOpenLesson: (id: string) => void;
}) {
  const t = useTranslations();
  const format = useFormatter();
  const counts = programCounts(program.lessons);
  // Buổi gần nhất chưa diễn ra mà chưa có giáo án: gợi ý soạn tiếp.
  const [now] = useState(() => Date.now());
  const nextToPlan = program.lessons.find(
    (lesson) =>
      lesson.status !== "CANCELLED" &&
      !lesson.plan &&
      Date.parse(lesson.endsAt) > now,
  );

  return (
    <div className="grid gap-4">
      {counts.total ? (
        <section aria-label={t("m04PubTitle")} className={cn(card, "grid")}>
          <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-t-xl bg-border sm:grid-cols-4">
            {(
              [
                ["m04PubStatWritten", counts.written],
                ["m04PubStatOpen", counts.open],
                ["m04PubStatScheduled", counts.scheduled],
                ["m04PubStatClosed", counts.closed],
              ] as const
            ).map(([label, value]) => (
              <div key={label} className="grid gap-0.5 bg-card px-4 py-3">
                <dt className="text-sm text-muted-foreground">{t(label)}</dt>
                <dd className="text-2xl leading-tight font-semibold tabular-nums">
                  {value}
                  {label === "m04PubStatWritten" ? (
                    <span className="text-base font-normal text-muted-foreground">
                      /{counts.total}
                    </span>
                  ) : null}
                </dd>
              </div>
            ))}
          </dl>
          <div className="flex flex-wrap items-center gap-2 border-t p-2">
            {nextToPlan && !readOnly ? (
              <Button
                variant="ghost"
                className="min-h-11 min-w-0 shrink max-sm:w-full max-sm:justify-between"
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
            <div className="ml-auto flex items-center gap-1">
              <Popover>
                <PopoverTrigger
                  aria-label={t("m04PubStatHelp")}
                  render={
                    <Button variant="ghost" size="icon" className="size-11" />
                  }
                >
                  <CircleHelp className="text-muted-foreground" />
                </PopoverTrigger>
                <PopoverContent>
                  <p>{t("m04PubStatHelpBody")}</p>
                </PopoverContent>
              </Popover>
              {program.class.publishable && !readOnly ? (
                <Button
                  variant="outline"
                  className="min-h-11"
                  onClick={onSettings}
                >
                  <SlidersHorizontal aria-hidden />
                  {t("m04PubSettings")}
                </Button>
              ) : null}
            </div>
          </div>
        </section>
      ) : (
        <section
          className={cn(card, "flex flex-wrap items-center gap-3 p-4 text-sm")}
        >
          <p className="flex-1 text-muted-foreground">
            {t("m04ProgramNoLessons")}
          </p>
          <Link
            href={`/giaovien/lop-hoc/${encodeURIComponent(classId)}?tab=lich-hoc`}
            className={cn(buttonVariants({ variant: "outline" }), "min-h-11")}
          >
            <CalendarDays aria-hidden />
            {t("m04ProgramOpenSchedule")}
          </Link>
        </section>
      )}
      <SyllabusCard
        classId={classId}
        timezone={program.class.timezone}
        readOnly={readOnly}
        onChanged={reload}
      />
      <ClassDocumentsTab classId={classId} readOnly={documentsReadOnly} />
    </div>
  );
}
