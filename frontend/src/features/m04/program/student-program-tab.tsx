"use client";
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import {
  ArrowLeft,
  BookMarked,
  ChevronLeft,
  ChevronRight,
  Clock,
  Loader2,
  LockKeyhole,
  Paperclip,
  Printer,
  RotateCw,
} from "lucide-react";
import type { ProgramContentStatus } from "@qllh/domain/client";
import { Button } from "@qllh/ui/components/button";
import { Skeleton } from "@qllh/ui/components/skeleton";
import { toast } from "@qllh/ui/components/sonner";
import { cn } from "@qllh/ui/lib/utils";
import { MascotNotice } from "@/features/mascot";
import { useQueryNavigate } from "@/features/portals/shared/query-link";
import { useLiveRefresh } from "@/features/realtime/use-live-refresh";
import { useErrorText } from "@/lib/api-client";
import { useApiQuery } from "@/lib/api-query";
import { MemberLessonAssignments } from "@/features/m05/assignments/member-lesson-assignments";
import { MemberDocumentsList } from "../library/member-documents";
import { memberProgramHref } from "./links";
import { card, PublicContentView } from "./plan-view";
import { lessonPlanPrintHtml, printHtml } from "./print-plan";
import { OVERVIEW } from "./program-list";
import { ContentStatus, lessonHeld, ProgramRoadmap } from "./program-roadmap";
import { useProgramTime } from "./publication/use-program-time";
import type { MemberProgram, MemberProgramLesson } from "./types";

const TOPICS = ["documents", "program", "schedule", "membership"] as const;
const layout =
  "grid grid-cols-1 gap-4 lg:grid-cols-[17rem_minmax(0,1fr)] xl:grid-cols-[19rem_minmax(0,1fr)]";

/** Quay lại tab sau khi rời đi: tải lại, phòng khi tín hiệu trực tiếp bị lỡ. */
function useRefreshOnReturn(refresh: () => unknown) {
  const latest = useRef(refresh);
  useEffect(() => {
    latest.current = refresh;
  });
  useEffect(() => {
    const run = () => {
      if (document.visibilityState === "visible") void latest.current();
    };
    document.addEventListener("visibilitychange", run);
    window.addEventListener("online", run);
    return () => {
      document.removeEventListener("visibilitychange", run);
      window.removeEventListener("online", run);
    };
  }, []);
}

/**
 * Tab Chương trình của học viên (ADR 0015): chỉ đọc bản giáo viên đã công bố.
 * Buổi chưa mở vẫn có trong lộ trình, xem được lịch và tài liệu đã chia sẻ.
 */
export function StudentProgramTab({ membershipId }: { membershipId: string }) {
  const t = useTranslations();
  const errorText = useErrorText();
  const navigate = useQueryNavigate();
  const params = useSearchParams();
  const client = useQueryClient();
  const url = `/api/m04/me/classes/${encodeURIComponent(membershipId)}/program`;
  const query = useApiQuery<MemberProgram>(url);
  // Gộp nhịp tín hiệu lâu hơn mặc định để không tải lại liên tục.
  useLiveRefresh([...TOPICS, "assignments"], () => query.refetch(), {
    delayMs: 1500,
  });
  useRefreshOnReturn(() => query.refetch());
  // Vừa mất quyền xem lớp: bỏ mọi bản đã tải, không để lại trên màn hình.
  const denied = query.error?.code === "MEMBERSHIP_NOT_FOUND";
  useEffect(() => {
    if (denied)
      client.removeQueries({
        predicate: ({ queryKey }) =>
          String(queryKey[1] ?? "").startsWith(`${url}/lessons/`),
      });
  }, [client, denied, url]);
  const data = denied ? null : (query.data ?? null);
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
      <div className={layout} aria-busy>
        <Skeleton className="hidden h-96 rounded-xl lg:block" />
        <Skeleton className="h-80 rounded-xl" />
      </div>
    );

  const requested = params.get("buoi") ?? OVERVIEW;
  const index = data.lessons.findIndex((lesson) => lesson.id === requested);
  const lesson = data.lessons[index] ?? null;
  const select = (id: string) =>
    navigate(memberProgramHref(id || undefined), { replace: true });

  return (
    <div className={layout}>
      <nav
        aria-label={t("m04PubMineRoadmap")}
        className={cn(
          card,
          "hidden min-w-0 overflow-hidden lg:sticky lg:top-20 lg:flex lg:max-h-[calc(100dvh-6rem)] lg:flex-col lg:self-start",
        )}
      >
        <h2 className="border-b px-4 py-3 text-sm font-semibold">
          {t("m04PubMineRoadmap")}
        </h2>
        <ProgramRoadmap
          withOverview
          lessons={data.lessons}
          selected={lesson ? lesson.id : OVERVIEW}
          onSelect={select}
        />
      </nav>
      <div className="grid min-w-0 content-start gap-4">
        {lesson ? (
          <LessonView
            key={lesson.id}
            membershipId={membershipId}
            className={data.class.name}
            url={`${url}/lessons/${encodeURIComponent(lesson.id)}`}
            lesson={lesson}
            index={index}
            total={data.lessons.length}
            onGone={() => void query.refetch()}
            onBack={() => select(OVERVIEW)}
            prev={
              index > 0 ? () => select(data.lessons[index - 1]!.id) : undefined
            }
            next={
              index + 1 < data.lessons.length
                ? () => select(data.lessons[index + 1]!.id)
                : undefined
            }
          />
        ) : (
          <Overview
            membershipId={membershipId}
            data={data}
            gone={requested !== OVERVIEW && !query.isFetching}
            onSelect={select}
          />
        )}
      </div>
    </div>
  );
}

function Overview({
  membershipId,
  data,
  gone,
  onSelect,
}: {
  membershipId: string;
  data: MemberProgram;
  /** Liên kết trỏ tới buổi không còn xem được. */
  gone: boolean;
  onSelect: (id: string) => void;
}) {
  const t = useTranslations();
  const [now] = useState(() => Date.now());
  const next = data.lessons.find((lesson) => !lessonHeld(lesson, now));
  const time = useProgramTime(next?.timezone ?? "UTC");
  return (
    <>
      {gone ? (
        <div
          role="alert"
          className="grid gap-0.5 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-900 dark:text-amber-200"
        >
          <p className="font-medium">{t("m04PubMineGone")}</p>
          <p>{t("m04PubMineGoneBody")}</p>
        </div>
      ) : null}
      {next ? (
        <button
          type="button"
          onClick={() => onSelect(next.id)}
          className={cn(
            card,
            "flex min-h-16 items-center gap-3 p-4 text-left outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50",
          )}
        >
          <span className="grid min-w-0 flex-1 gap-0.5">
            <span className="text-sm text-muted-foreground">
              {t("m04PubMineNext")} · {time.full(next.startsAt)}
            </span>
            <span className="truncate text-base font-semibold">
              {next.publishedTitle ||
                next.title ||
                t("m04ProgramLessonCode", { code: next.code })}
            </span>
            <ContentStatus lesson={next} />
          </span>
          <ChevronRight
            aria-hidden
            className="size-5 shrink-0 text-muted-foreground"
          />
        </button>
      ) : null}
      <section className={cn(card, "grid gap-2 p-4")}>
        <SectionTitle icon={BookMarked}>{t("m04ProgramSyllabus")}</SectionTitle>
        {data.overview.visibility === "VISIBLE" ? (
          <p className="text-sm break-words whitespace-pre-line">
            {data.overview.content}
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">
            {t("m04PubMineNoOverview")}
          </p>
        )}
      </section>
      <section className={cn(card, "lg:hidden")}>
        <h2 className="border-b px-4 py-3 text-base font-semibold">
          {t("m04PubMineRoadmap")}
        </h2>
        {data.lessons.length ? (
          <ProgramRoadmap
            lessons={data.lessons}
            selected={OVERVIEW}
            onSelect={onSelect}
          />
        ) : (
          <p className="p-4 text-sm text-muted-foreground">
            {t("m04PubMineNoLessons")}
          </p>
        )}
      </section>
      <section className="grid gap-3">
        <SectionTitle icon={Paperclip}>
          {t("m04ProgramClassMaterials")}
        </SectionTitle>
        <MemberDocumentsList
          membershipId={membershipId}
          showClassFilter={false}
          fixedScope=""
        />
      </section>
    </>
  );
}

function SectionTitle({
  icon: Icon,
  children,
}: {
  icon: React.ComponentType<{ className?: string }>;
  children: React.ReactNode;
}) {
  return (
    <h2 className="flex items-center gap-2 text-base font-semibold">
      <Icon aria-hidden className="size-4 text-muted-foreground" />
      {children}
    </h2>
  );
}

const POLL_MS = 30_000;
const POLL_MAX = 10;
/** Mốc xa hơn thì không hẹn giờ trong trang: tín hiệu trực tiếp sẽ lo. */
const WATCH_MAX_MS = 6 * 3_600_000;

/**
 * Tới giờ hẹn thì hỏi lại MÁY CHỦ chứ không tự mở theo đồng hồ máy khách; đang
 * chờ xử lý thì hỏi mỗi 30 giây, tối đa 5 phút.
 */
function useReleaseWatch(
  status: ProgramContentStatus,
  releaseAt: string | undefined,
  refresh: () => unknown,
) {
  const latest = useRef(refresh);
  useEffect(() => {
    latest.current = refresh;
  });
  useEffect(() => {
    if (status === "WAITING_PROCESSING") {
      let left = POLL_MAX;
      const timer = setInterval(() => {
        void latest.current();
        if (--left <= 0) clearInterval(timer);
      }, POLL_MS);
      return () => clearInterval(timer);
    }
    if (status !== "SCHEDULED" || !releaseAt) return;
    const wait = Date.parse(releaseAt) - Date.now() + 2000;
    if (wait > WATCH_MAX_MS) return;
    const timer = setTimeout(() => void latest.current(), Math.max(wait, 2000));
    return () => clearTimeout(timer);
  }, [status, releaseAt]);
}

function LessonView({
  membershipId,
  className,
  url,
  lesson,
  index,
  total,
  onGone,
  onBack,
  prev,
  next,
}: {
  membershipId: string;
  className: string;
  url: string;
  lesson: MemberProgram["lessons"][number];
  index: number;
  total: number;
  /** Buổi không còn xem được: tải lại lộ trình (sẽ về Tổng quát). */
  onGone: () => void;
  onBack: () => void;
  prev?: () => void;
  next?: () => void;
}) {
  const t = useTranslations();
  const format = useFormatter();
  const locale = useLocale();
  const errorText = useErrorText();
  const programTime = useProgramTime(lesson.timezone);
  const query = useApiQuery<MemberProgramLesson>(url);
  const refresh = () => query.refetch();
  useLiveRefresh(TOPICS, refresh, { delayMs: 1500 });
  useRefreshOnReturn(refresh);
  const gone =
    query.error?.code === "LESSON_NOT_FOUND" ||
    query.error?.code === "MEMBERSHIP_NOT_FOUND";
  const goneRef = useRef(onGone);
  useEffect(() => {
    goneRef.current = onGone;
  });
  useEffect(() => {
    if (gone) goneRef.current();
  }, [gone]);
  // Không hiện bản trong bộ nhớ trước khi máy chủ xác nhận vẫn được xem.
  const detail = gone || !query.isFetchedAfterMount ? null : query.data;
  const status = detail?.contentStatus ?? lesson.contentStatus;
  useReleaseWatch(status, detail?.releaseAt, refresh);

  const shown = detail ?? lesson;
  const content = detail?.contentStatus === "OPEN" ? detail.content : undefined;
  const title =
    content?.title.trim() ||
    shown.title ||
    t("m04ProgramLessonCode", { code: shown.code });
  const clock = (iso: string) =>
    format.dateTime(new Date(iso), {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: shown.timezone,
    });
  const when = `${format.dateTime(new Date(shown.startsAt), {
    weekday: "long",
    day: "numeric",
    month: "numeric",
    year: "numeric",
    timeZone: shown.timezone,
  })} · ${clock(shown.startsAt)}–${clock(shown.endsAt)}`;

  const print = () => {
    if (!content) return;
    const ok = printHtml(
      lessonPlanPrintHtml({
        plan: { ...content, steps: [], teacherNote: "" },
        className,
        lessonLabel: `${shown.code}${shown.title ? ` · ${shown.title}` : ""}`,
        dateLabel: when,
        includeTeacherNote: false,
        lang: locale,
        labels: {
          heading: t("m04PubPrintStudentHeading"),
          objectives: t("m04ProgramObjectives"),
          steps: "",
          content: t("m04ProgramContent"),
          preparation: t("m04ProgramPreparation"),
          studentNotes: t("m04ProgramStudentNotes"),
          teacherNote: "",
          minutes: () => "",
          total: () => "",
        },
      }),
    );
    if (!ok) toast.error(t("m04ProgramPrintBlocked"));
  };

  return (
    <div className="grid gap-4 pb-20 lg:pb-0">
      <Button
        variant="ghost"
        className="min-h-11 justify-self-start px-2 lg:hidden"
        onClick={onBack}
      >
        <ArrowLeft aria-hidden />
        {t("m04PubMineRoadmap")}
      </Button>
      <header className={cn(card, "flex items-start gap-3 p-4")}>
        <div className="grid min-w-0 flex-1 gap-0.5">
          <p className="font-mono text-xs text-muted-foreground">
            {shown.code}
          </p>
          <h2 className="text-lg leading-snug font-semibold break-words">
            {title}
          </h2>
          <p className="text-sm text-muted-foreground first-letter:uppercase">
            {when}
          </p>
          {detail?.publishedAt && content ? (
            <p className="text-xs text-muted-foreground">
              {t("m04PubMinePublishedAt", {
                time: programTime.full(detail.publishedAt),
              })}
            </p>
          ) : null}
        </div>
        {content ? (
          <Button
            variant="outline"
            size="icon"
            className="size-11 shrink-0"
            aria-label={t("m04PubMinePrint")}
            onClick={print}
          >
            <Printer />
          </Button>
        ) : null}
      </header>

      {content ? (
        <PublicContentView content={content} />
      ) : detail ? (
        <LockedNotice
          status={detail.contentStatus}
          releaseAt={
            detail.releaseAt ? programTime.full(detail.releaseAt) : undefined
          }
          busy={query.isFetching}
          onReload={() => void refresh()}
        />
      ) : query.error && !gone ? (
        <MascotNotice
          variant="error"
          density="compact"
          title={errorText(query.error.code)}
          action={
            <Button
              variant="outline"
              className="min-h-11"
              onClick={() => void refresh()}
            >
              {t("retry")}
            </Button>
          }
        />
      ) : (
        <Skeleton className="h-48 rounded-xl" />
      )}

      {/* Bài tập giao riêng (M05): hiện cả khi nội dung buổi chưa mở. */}
      <MemberLessonAssignments
        items={lesson.assignments}
        timeZone={lesson.timezone}
      />

      <section className="grid gap-3">
        <SectionTitle icon={Paperclip}>
          {t("m04ProgramLessonMaterials")}
        </SectionTitle>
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
            onClick={prev}
          >
            <ChevronLeft />
          </Button>
          <span className="min-w-24 px-1 text-center text-sm font-medium">
            {t("m04ProgramLessonPosition", { index: index + 1, total })}
          </span>
          <Button
            variant="ghost"
            size="icon"
            className="size-11 rounded-full"
            aria-label={t("m04ProgramNextLesson")}
            disabled={!next}
            onClick={next}
          >
            <ChevronRight />
          </Button>
        </div>
      </div>
    </div>
  );
}

/** Nội dung chưa mở: nói rõ khi nào mở và vẫn xem được gì. */
function LockedNotice({
  status,
  releaseAt,
  busy,
  onReload,
}: {
  status: ProgramContentStatus;
  releaseAt?: string;
  busy: boolean;
  onReload: () => void;
}) {
  const t = useTranslations();
  const processing = status === "WAITING_PROCESSING";
  const Icon = status === "LOCKED" ? LockKeyhole : Clock;
  return (
    <section
      role="status"
      className={cn(
        card,
        "grid justify-items-center gap-2 px-4 py-8 text-center",
      )}
    >
      <span className="grid size-11 place-items-center rounded-full bg-muted">
        <Icon aria-hidden className="size-5 text-muted-foreground" />
      </span>
      <h3 className="text-base font-semibold">
        {t(processing ? "m04PubMineProcessingTitle" : "m04PubMineLockedTitle")}
      </h3>
      <p className="max-w-md text-sm text-muted-foreground">
        {processing
          ? t("m04PubMineProcessingBody")
          : status === "WAITING_COMPLETION"
            ? t("m04PubMineCompletionBody")
            : status === "SCHEDULED" && releaseAt
              ? t("m04PubMineScheduledBody", { time: releaseAt })
              : t("m04PubMineLockedBody")}
      </p>
      {status === "LOCKED" ? null : (
        <Button
          variant="outline"
          className="mt-1 min-h-11"
          disabled={busy}
          onClick={onReload}
        >
          {busy ? (
            <Loader2 aria-hidden className="animate-spin" />
          ) : (
            <RotateCw aria-hidden />
          )}
          {t("m04PubMineReload")}
        </Button>
      )}
    </section>
  );
}
