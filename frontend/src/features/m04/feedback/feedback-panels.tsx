"use client";
import Link from "next/link";
import {
  ArrowRight,
  BellRing,
  BookOpenCheck,
  ClipboardCheck,
  Mail,
  NotebookText,
} from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { feedbackRatings, type FeedbackRating } from "@qllh/domain/client";
import { Button } from "@qllh/ui/components/button";
import { cn } from "@qllh/ui/lib/utils";
import { FeedbackTags, RATING_STYLE, RatingBadge } from "./rating";
import type { FeedbackContent, LessonPlanBrief, RecentFeedback } from "./types";

const card = "rounded-xl border bg-card shadow-xs";

/** "Học viên sẽ thấy": bản xem trước đúng nội dung sẽ gửi. */
export function FeedbackPreview({
  classLabel,
  lessonCode,
  content,
  emailEnabled,
}: {
  classLabel: string;
  lessonCode: string;
  content: FeedbackContent;
  emailEnabled: boolean;
}) {
  const t = useTranslations();
  const empty = !content.rating;
  return (
    <section className={cn(card, "p-4")}>
      <h3 className="mb-3 text-sm font-semibold">{t("m04FbPreview")}</h3>
      <div className="rounded-lg bg-muted/50 p-3">
        <p className="mb-2 text-xs text-muted-foreground">
          {classLabel} · {t("m04FbLessonLabel", { code: lessonCode })}
        </p>
        {empty ? (
          <p className="text-sm text-muted-foreground">
            {t("m04FbPreviewEmpty")}
          </p>
        ) : (
          <div className="space-y-2">
            <RatingBadge rating={content.rating!} />
            <FeedbackTags tags={content.tags} customTags={content.customTags} />
            {content.message.trim() ? (
              <p className="text-sm whitespace-pre-line">{content.message}</p>
            ) : null}
          </div>
        )}
      </div>
      <ul className="mt-3 space-y-1.5 text-xs text-muted-foreground">
        <li className="flex items-center gap-2">
          <BellRing aria-hidden className="size-3.5 text-emerald-600" />
          {t("m04FbChannelApp")}
        </li>
        <li className="flex items-center gap-2">
          <Mail
            aria-hidden
            className={cn(
              "size-3.5",
              emailEnabled ? "text-emerald-600" : "text-muted-foreground/60",
            )}
          />
          {emailEnabled ? t("m04FbChannelEmail") : t("m04FbChannelEmailOff")}
        </li>
      </ul>
    </section>
  );
}

/** Ba nhận xét đã gửi gần nhất của học viên (trước buổi đang xem). */
export function RecentFeedbackList({ items }: { items: RecentFeedback[] }) {
  const t = useTranslations();
  const format = useFormatter();
  return (
    <section className={cn(card, "p-4")}>
      <h3 className="mb-3 text-sm font-semibold">{t("m04FbRecent")}</h3>
      {items.length ? (
        <ol className="space-y-3">
          {items.map((item) => (
            <li key={item.lessonId} className="space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span className="font-medium text-foreground">
                  {item.lessonCode}
                </span>
                {format.dateTime(new Date(item.startsAt), {
                  day: "numeric",
                  month: "numeric",
                })}
                {item.rating ? <RatingBadge rating={item.rating} /> : null}
              </div>
              {item.message.trim() ? (
                <p className="line-clamp-2 text-sm text-muted-foreground">
                  {item.message}
                </p>
              ) : null}
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-sm text-muted-foreground">{t("m04FbRecentEmpty")}</p>
      )}
    </section>
  );
}

/** Màn "Cả lớp": tóm tắt buổi, cảm xúc buổi, điểm danh, kế hoạch, kênh nhận. */
export function LessonOverview({
  stats,
  distribution,
  plan,
  planHref,
  emailEnabled,
  attendance,
  onStart,
}: {
  stats: { eligible: number; rated: number; sent: number; sendable: number };
  distribution: Record<FeedbackRating, number>;
  plan: LessonPlanBrief | null;
  /** Tab Chương trình của buổi (nơi duy nhất soạn giáo án). */
  planHref: string;
  emailEnabled: boolean;
  attendance: {
    saved: number;
    eligible: number;
    defaulted: number;
    canSave: boolean;
    saving: boolean;
    href: string;
    onSave: () => void;
  } | null;
  onStart: (() => void) | null;
}) {
  const t = useTranslations();
  const total = feedbackRatings.reduce((sum, r) => sum + distribution[r], 0);
  const tiles = [
    { label: t("m04FbStatRated"), value: `${stats.rated}/${stats.eligible}` },
    { label: t("m04FbStatSent"), value: `${stats.sent}/${stats.eligible}` },
    { label: t("m04FbStatReady"), value: String(stats.sendable) },
  ];
  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-3 gap-2 sm:gap-3">
        {tiles.map((tile) => (
          <div key={tile.label} className={cn(card, "px-3 py-3 sm:px-4")}>
            <dt className="truncate text-xs text-muted-foreground">
              {tile.label}
            </dt>
            <dd className="mt-1 text-xl font-semibold tabular-nums sm:text-2xl">
              {tile.value}
            </dd>
          </div>
        ))}
      </dl>

      <div className="grid gap-4 md:grid-cols-2">
        <section className={cn(card, "p-4")}>
          <h3 className="mb-3 text-sm font-semibold">{t("m04FbMood")}</h3>
          {total ? (
            <>
              <div className="flex h-3 overflow-hidden rounded-full bg-muted">
                {feedbackRatings.map((rating) =>
                  distribution[rating] ? (
                    <span
                      key={rating}
                      className={RATING_STYLE[rating].solid}
                      style={{
                        width: `${(distribution[rating] / total) * 100}%`,
                      }}
                    />
                  ) : null,
                )}
              </div>
              <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-sm">
                {feedbackRatings.map((rating) => {
                  const style = RATING_STYLE[rating];
                  return (
                    <li key={rating} className="flex items-center gap-1.5">
                      <span
                        aria-hidden
                        className={cn("size-2.5 rounded-full", style.solid)}
                      />
                      <span className="text-muted-foreground">
                        {t(style.label)}
                      </span>
                      <span className="font-medium tabular-nums">
                        {distribution[rating]}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              {t("m04FbMoodEmpty")}
            </p>
          )}
        </section>

        {attendance ? (
          <section className={cn(card, "flex flex-col p-4")}>
            <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold">
              <ClipboardCheck
                aria-hidden
                className="size-4 text-muted-foreground"
              />
              {t("m04FbAttendanceCard")}
            </h3>
            <p className="flex-1 text-sm text-muted-foreground">
              {attendance.saved >= attendance.eligible
                ? t("m04FbAttendanceAllSaved", { total: attendance.eligible })
                : t("m04FbAttendanceUnsaved", {
                    count: attendance.eligible - attendance.saved,
                  })}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {attendance.canSave ? (
                <Button
                  size="lg"
                  disabled={attendance.saving}
                  onClick={attendance.onSave}
                >
                  {t("m04FbSaveAttendance")}
                </Button>
              ) : null}
              <Link
                href={attendance.href}
                className="inline-flex h-9 items-center gap-1 rounded-lg px-2.5 text-sm text-primary hover:bg-muted"
              >
                {t("m04FbOpenAttendance")}
                <ArrowRight aria-hidden className="size-3.5" />
              </Link>
            </div>
          </section>
        ) : null}

        <section className={cn(card, "flex flex-col p-4")}>
          <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold">
            <NotebookText
              aria-hidden
              className="size-4 text-muted-foreground"
            />
            {t("m04FbPlan")}
          </h3>
          {plan ? (
            <div className="flex-1 space-y-1.5 text-sm">
              {plan.title ? (
                <p className="font-medium break-words">{plan.title}</p>
              ) : null}
              {plan.objectives ? (
                <p className="line-clamp-3 break-words whitespace-pre-line text-muted-foreground">
                  {plan.objectives}
                </p>
              ) : null}
              {plan.steps.length ? (
                <ol className="list-inside list-decimal space-y-0.5">
                  {plan.steps.slice(0, 5).map((step, index) => (
                    <li key={index} className="truncate">
                      {step.title}
                      {step.minutes ? (
                        <span className="text-xs text-muted-foreground tabular-nums">
                          {" "}
                          · {t("m04ProgramMinutes", { count: step.minutes })}
                        </span>
                      ) : null}
                    </li>
                  ))}
                </ol>
              ) : !plan.objectives && plan.content ? (
                <p className="line-clamp-4 break-words whitespace-pre-line">
                  {plan.content}
                </p>
              ) : null}
            </div>
          ) : (
            <p className="flex-1 text-sm text-muted-foreground">
              {t("m04FbPlanEmpty")}
            </p>
          )}
          <Link
            href={planHref}
            className="mt-3 inline-flex h-9 w-fit items-center gap-1 rounded-lg px-2.5 text-sm text-primary hover:bg-muted"
          >
            {plan ? t("m04FbOpenPlan") : t("m04ProgramWritePlan")}
            <ArrowRight aria-hidden className="size-3.5" />
          </Link>
        </section>

        <section className={cn(card, "space-y-3 p-4")}>
          <div>
            <h3 className="mb-2 text-sm font-semibold">{t("m04FbDelivery")}</h3>
            <ul className="flex flex-wrap gap-2 text-sm">
              <li className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-1 text-emerald-800 dark:text-emerald-300">
                <BellRing aria-hidden className="size-3.5" />
                {t("m04FbChannelApp")}
              </li>
              <li
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1",
                  emailEnabled
                    ? "bg-emerald-500/10 text-emerald-800 dark:text-emerald-300"
                    : "bg-muted text-muted-foreground line-through",
                )}
              >
                <Mail aria-hidden className="size-3.5" />
                {t("m04FbChannelEmail")}
              </li>
            </ul>
          </div>
          <p className="flex items-center gap-2 border-t pt-3 text-sm text-muted-foreground">
            <BookOpenCheck aria-hidden className="size-4" />
            {t("m04FbHomework")}
            <span className="rounded-full bg-muted px-2 py-0.5 text-xs">
              {t("m04FbComing")}
            </span>
          </p>
        </section>
      </div>

      {onStart ? (
        <div className="flex justify-center pt-2">
          <Button size="lg" onClick={onStart}>
            {t("m04FbStartFirst")}
            <ArrowRight aria-hidden />
          </Button>
        </div>
      ) : null}
    </div>
  );
}
