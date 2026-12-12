"use client";
import { useId, useState } from "react";
import { useTranslations } from "next-intl";
import {
  CalendarClock,
  CalendarX,
  Eye,
  EyeOff,
  FilePen,
  MoreHorizontal,
  Send,
  TriangleAlert,
} from "lucide-react";
import {
  programLessonState,
  type ProgramBlockReason,
  type ProgramPublicContent,
  type ProgramReleaseReason,
} from "@qllh/domain/client";
import { Button } from "@qllh/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@qllh/ui/components/dropdown-menu";
import { cn } from "@qllh/ui/lib/utils";
import { card } from "../plan-view";
import type { LessonPlanData } from "../types";
import { Note, PreviewToggle } from "./dialog-parts";
import type { ReleaseKind } from "./release-dialog";
import { PublicationState } from "./state-label";
import type { TimingMode } from "./timing-fields";
import { useProgramTime } from "./use-program-time";

type OpenRelease = (kind: ReleaseKind, mode?: TimingMode) => void;

export type PublicationFacts = {
  lesson: LessonPlanData["lesson"];
  publication: LessonPlanData["publication"];
  /** Tính từ chữ đang gõ, không chờ lưu xong. */
  changed: boolean;
  pendingDiffers: boolean;
  /** Vì sao chưa công bố được; null = được. */
  block: ProgramBlockReason | null;
};

/** Trạng thái và nút chính theo ngữ cảnh (6.1): không bao giờ có hai nút chính. */
export function publicationView({
  lesson,
  publication,
  changed,
}: PublicationFacts) {
  const state = programLessonState({
    lesson,
    visibility: publication.visibility,
    hasPending: publication.pending !== null,
    hasUnpublishedChanges: changed,
  });
  const primary = publication.pending
    ? ("SCHEDULE" as const)
    : state === "HIDDEN"
      ? ("SHOW" as const)
      : state === "VISIBLE_CHANGED"
        ? ("UPDATE" as const)
        : state === "VISIBLE" || state === "LESSON_CANCELLED"
          ? null
          : ("PUBLISH" as const);
  return { state, primary };
}

/**
 * Nút công bố chính. `compact`: bản ngắn cho thanh nổi trên điện thoại. Khi có
 * lịch chờ, nút mở phần lịch ngay trong trang thay vì một hộp khác.
 */
export function PublicationCta({
  facts,
  compact = false,
  scheduleOpen,
  scheduleId,
  describedBy,
  onToggleSchedule,
  onRelease,
}: {
  facts: PublicationFacts;
  compact?: boolean;
  scheduleOpen: boolean;
  scheduleId: string;
  describedBy?: string;
  onToggleSchedule: () => void;
  onRelease: OpenRelease;
}) {
  const t = useTranslations();
  const { primary } = publicationView(facts);
  if (!primary) return null;
  if (primary === "SCHEDULE")
    return (
      <Button
        className="min-h-11"
        aria-expanded={scheduleOpen}
        aria-controls={scheduleId}
        onClick={onToggleSchedule}
      >
        <CalendarClock aria-hidden />
        {t(
          compact
            ? "m04PubViewScheduleShort"
            : scheduleOpen
              ? "m04PubHideSchedule"
              : "m04PubViewSchedule",
        )}
      </Button>
    );
  const view = {
    PUBLISH: {
      icon: Send,
      text: compact ? "m04PubPublishShort" : "m04PubPublish",
      kind: "PUBLISH",
    },
    UPDATE: {
      icon: Send,
      text: compact ? "m04PubUpdateShort" : "m04PubUpdate",
      kind: "PUBLISH",
    },
    SHOW: {
      icon: Eye,
      text: compact ? "m04PubShowShort" : "m04PubShow",
      kind: "SHOW_EXISTING",
    },
  } as const;
  const { icon: Icon, text, kind } = view[primary];
  // "Nội dung trống" chỉ chặn công bố bản soạn, không chặn hiện lại bản cũ.
  const blocked =
    facts.block !== null &&
    !(primary === "SHOW" && facts.block === "EMPTY_PUBLIC_CONTENT");
  return (
    <Button
      className="min-h-11"
      disabled={blocked}
      aria-describedby={blocked ? describedBy : undefined}
      onClick={() => onRelease(kind)}
    >
      <Icon aria-hidden />
      {t(text)}
    </Button>
  );
}

/**
 * Khung "Nội dung học viên" đầu màn soạn: học viên đang thấy gì, có gì chưa
 * công bố, lịch đang chờ và một nút chính. Tách hẳn khỏi trạng thái lưu.
 */
export function PublicationBar({
  facts,
  scheduleOpen,
  scheduleId,
  blockId,
  onToggleSchedule,
  onRelease,
}: {
  facts: PublicationFacts;
  scheduleOpen: boolean;
  scheduleId: string;
  /** Id của dòng lý do chưa công bố được (nút bị khóa trỏ tới). */
  blockId: string;
  onToggleSchedule: () => void;
  onRelease: OpenRelease;
}) {
  const t = useTranslations();
  const id = useId();
  const { lesson, publication, changed, block } = facts;
  const time = useProgramTime(lesson.timezone);
  const { state, primary } = publicationView(facts);
  const { pending, issue } = publication;
  const published = publication.publishedAt
    ? time.full(publication.publishedAt)
    : "";
  const hint =
    publication.visibility === "VISIBLE"
      ? changed
        ? t("m04PubChangedHint", { time: published })
        : t("m04PubVisibleAt", { time: published })
      : publication.visibility === "HIDDEN"
        ? t("m04PubHiddenHint")
        : t("m04PubNeverHint");
  const usable = block === null || block === "EMPTY_PUBLIC_CONTENT";
  const showBlock =
    block !== null &&
    state !== "VISIBLE" &&
    !(block === "EMPTY_PUBLIC_CONTENT" && (pending || primary === "SHOW"));
  const canHide = usable && publication.visibility === "VISIBLE";
  const canPublishDraft =
    block === null && (publication.visibility === "HIDDEN" || pending);
  const hasMenu = canHide || canPublishDraft;

  return (
    <section
      aria-labelledby={`${id}-title`}
      className={cn(card, "grid scroll-mt-20 gap-3 p-3 sm:p-4")}
    >
      <div className="flex flex-wrap items-center gap-3">
        <div className="grid min-w-0 flex-1 basis-60 gap-0.5">
          <h3
            id={`${id}-title`}
            className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold"
          >
            {t("m04PubBarTitle")}
            <PublicationState
              state={state}
              publication={publication}
              timezone={lesson.timezone}
            />
          </h3>
          <p className="text-sm text-muted-foreground">
            {hint}
            {pending
              ? ` ${pending.dueAt ? t("m04PubPendingAt", { time: time.full(pending.dueAt) }) : t("m04PubPendingAfter")}`
              : null}
          </p>
          {showBlock ? (
            <p
              id={blockId}
              className="text-sm text-amber-800 dark:text-amber-200"
            >
              {t(`m04PubBlock_${block as "LESSON_CANCELLED"}`)}
            </p>
          ) : null}
        </div>
        <div className="flex items-center gap-2">
          {/* Màn hẹp: nút chính nằm ở thanh nổi dưới đáy, không lặp ở đây. */}
          <span className="hidden lg:inline-flex">
            <PublicationCta
              facts={facts}
              scheduleOpen={scheduleOpen}
              scheduleId={scheduleId}
              describedBy={blockId}
              onToggleSchedule={onToggleSchedule}
              onRelease={onRelease}
            />
          </span>
          {hasMenu ? (
            <DropdownMenu>
              <DropdownMenuTrigger
                aria-label={t("m04PubMore")}
                render={
                  <Button
                    variant="outline"
                    size="icon"
                    className="size-11 shrink-0"
                  />
                }
              >
                <MoreHorizontal />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60">
                {canPublishDraft ? (
                  <DropdownMenuItem
                    className="min-h-11"
                    onClick={() => onRelease("PUBLISH", "NOW")}
                  >
                    <FilePen />
                    {t("m04PubPublishDraft")}
                  </DropdownMenuItem>
                ) : null}
                {canHide ? (
                  <>
                    {canPublishDraft ? <DropdownMenuSeparator /> : null}
                    <DropdownMenuItem
                      className="min-h-11"
                      onClick={() => onRelease("HIDE")}
                    >
                      <EyeOff />
                      {t("m04PubHide")}
                    </DropdownMenuItem>
                  </>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>
      </div>

      {issue ? (
        <Note tone="warning">
          <p className="font-medium">{t("m04PubIssueTitle")}</p>
          <p>
            {[
              issue.reasonCode
                ? t(`m04PubReason_${issue.reasonCode as ProgramReleaseReason}`)
                : null,
              time.full(issue.at),
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </Note>
      ) : null}

      <div id={scheduleId} hidden={!pending || !scheduleOpen}>
        {pending && scheduleOpen ? (
          <PendingDetails
            facts={facts}
            pending={pending}
            content={publication.pendingContent}
            usable={usable}
            onRelease={onRelease}
          />
        ) : null}
      </div>
      {pending && !scheduleOpen && facts.pendingDiffers ? (
        <p className="flex items-start gap-2 text-sm text-amber-800 dark:text-amber-200">
          <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          {t("m04PubPendingDiffers")}
        </p>
      ) : null}
    </section>
  );
}

function PendingDetails({
  facts,
  pending,
  content,
  usable,
  onRelease,
}: {
  facts: PublicationFacts;
  pending: NonNullable<LessonPlanData["publication"]["pending"]>;
  content: ProgramPublicContent | null;
  usable: boolean;
  onRelease: OpenRelease;
}) {
  const t = useTranslations();
  const time = useProgramTime(facts.lesson.timezone);
  const [now] = useState(() => Date.now());
  const device = pending.dueAt ? time.device(pending.dueAt) : null;
  return (
    <div className="grid gap-3 rounded-lg border bg-muted/30 p-3 text-sm dark:bg-muted/10">
      <dl className="grid gap-2 sm:grid-cols-3">
        {[
          [
            t("m04PubPendingTime"),
            pending.dueAt
              ? Date.parse(pending.dueAt) <= now
                ? t("m04PubPendingDue")
                : `${time.full(pending.dueAt)} (${facts.lesson.timezone})`
              : t("m04PubPendingAfter"),
          ],
          [
            t("m04PubPendingMode"),
            time.mode(pending.mode, pending.offsetMinutes),
          ],
          [t("m04PubPendingFrozen"), time.full(pending.frozenAt)],
        ].map(([label, value]) => (
          <div key={label} className="grid content-start gap-0.5">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="font-medium break-words">{value}</dd>
          </div>
        ))}
      </dl>
      {device ? (
        <p className="text-xs text-muted-foreground">
          {t("m04PubDeviceTime", { time: device })}
        </p>
      ) : null}
      {facts.pendingDiffers ? (
        <Note tone="warning">
          <p>{t("m04PubPendingDiffers")}</p>
        </Note>
      ) : null}
      {content ? (
        <PreviewToggle content={content} label={t("m04PubViewPending")} />
      ) : null}
      {usable ? (
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            className="min-h-11 max-sm:flex-1"
            onClick={() => onRelease("RESCHEDULE")}
          >
            <CalendarClock aria-hidden />
            {t("m04PubReschedule")}
          </Button>
          {facts.pendingDiffers && facts.block === null ? (
            <Button
              variant="outline"
              className="min-h-11 max-sm:flex-1"
              onClick={() => onRelease("REPLACE_PENDING_CONTENT")}
            >
              <FilePen aria-hidden />
              {t("m04PubReplacePending")}
            </Button>
          ) : null}
          <Button
            variant="outline"
            className="min-h-11 text-destructive max-sm:flex-1"
            onClick={() => onRelease("CANCEL_PENDING")}
          >
            <CalendarX aria-hidden />
            {t("m04PubCancelPending")}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
