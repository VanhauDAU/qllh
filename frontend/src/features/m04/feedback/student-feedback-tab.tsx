"use client";
import { useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { ratingScore } from "@qllh/domain/client";
import { Button } from "@qllh/ui/components/button";
import { cn } from "@qllh/ui/lib/utils";
import { useErrorText } from "@/lib/api-client";
import { useApiQuery } from "@/lib/api-query";
import { MascotLoader, MascotNotice } from "@/features/mascot";
import { EmptyState } from "@/features/portals/shared/data-panel";
import { useLiveRefresh } from "@/features/realtime/use-live-refresh";
import { FeedbackTags, RATING_STYLE, RatingBadge } from "./rating";
import type { MemberFeedback } from "./types";

/** Số buổi gần nhất hiện ở dải biểu đồ nhỏ. */
const TREND_COUNT = 12;

/**
 * Tab Nhận xét của học viên: chỉ bản giáo viên đã gửi (Q01), mới nhất trước.
 * `?buoi=` (từ thông báo/email) làm nổi và cuộn tới đúng buổi.
 */
export function StudentFeedbackTab({ membershipId }: { membershipId: string }) {
  const t = useTranslations();
  const format = useFormatter();
  const errorText = useErrorText();
  const focus = useSearchParams().get("buoi");
  const query = useApiQuery<MemberFeedback>(
    `/api/m04/me/feedback?membershipId=${encodeURIComponent(membershipId)}`,
  );
  useLiveRefresh(["feedback", "schedule"], query.refetch);
  const items = query.data?.items ?? null;

  useEffect(() => {
    if (!focus || !items) return;
    document
      .getElementById(`fb-${focus}`)
      ?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [focus, items]);

  if (!items && query.error)
    return (
      <MascotNotice
        variant="error"
        title={t("m04FbError")}
        description={errorText(query.error.code)}
        action={
          <Button onClick={() => void query.refetch()}>
            {t("m04FbRetry")}
          </Button>
        }
      />
    );
  if (!items) return <MascotLoader active layout="page" />;
  if (!items.length)
    return (
      <EmptyState
        mascot="empty"
        title={t("m04FbStudentEmpty")}
        description={t("m04FbStudentEmptyHint")}
      />
    );

  const trend = items.slice(0, TREND_COUNT).reverse();
  return (
    <div className="mx-auto w-full max-w-3xl space-y-4">
      <section className="rounded-xl border bg-card p-4 shadow-xs">
        <div className="mb-3 flex items-baseline justify-between gap-2">
          <h2 className="text-sm font-semibold">{t("m04FbStudentTrend")}</h2>
          <span className="text-xs text-muted-foreground">
            {t("m04FbStudentCount", { count: items.length })}
          </span>
        </div>
        <ol
          className="flex h-20 items-end gap-1.5"
          aria-label={t("m04FbStudentTrend")}
        >
          {trend.map((item) => (
            <li
              key={item.lessonId}
              className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1"
              title={`${item.lessonCode} · ${t(RATING_STYLE[item.rating].label)}`}
            >
              <span
                className={cn(
                  "w-full max-w-8 rounded-t-md",
                  RATING_STYLE[item.rating].solid,
                )}
                style={{ height: `${ratingScore(item.rating) * 25}%` }}
              />
              <span className="sr-only">
                {item.lessonCode}: {t(RATING_STYLE[item.rating].label)}
              </span>
            </li>
          ))}
        </ol>
      </section>

      <ol className="space-y-3">
        {items.map((item) => (
          <li
            key={item.lessonId}
            id={`fb-${item.lessonId}`}
            className={cn(
              "scroll-mt-24 rounded-xl border bg-card p-4 shadow-xs",
              focus === item.lessonId && "ring-2 ring-primary",
            )}
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold">
                {t("m04FbLessonLabel", { code: item.lessonCode })}
              </span>
              <span className="text-xs text-muted-foreground">
                {format.dateTime(new Date(item.startsAt), {
                  weekday: "short",
                  day: "numeric",
                  month: "numeric",
                })}
                {item.lessonTitle ? ` · ${item.lessonTitle}` : ""}
              </span>
              <span className="ml-auto flex items-center gap-2">
                {item.sendCount > 1 ? (
                  <span className="text-xs text-muted-foreground">
                    {t("m04FbStudentUpdated")}
                  </span>
                ) : null}
                <RatingBadge rating={item.rating} />
              </span>
            </div>
            {item.tags.length || item.customTags.length ? (
              <div className="mt-3">
                <FeedbackTags tags={item.tags} customTags={item.customTags} />
              </div>
            ) : null}
            {item.message.trim() ? (
              <p className="mt-3 text-sm leading-relaxed whitespace-pre-line">
                {item.message}
              </p>
            ) : null}
          </li>
        ))}
      </ol>
    </div>
  );
}
