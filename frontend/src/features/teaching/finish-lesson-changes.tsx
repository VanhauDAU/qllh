"use client";

import { useEffect, useRef } from "react";
import { useTranslations } from "next-intl";
import { StatusBadge } from "@/features/m03/attendance/status";
import { FeedbackTags, RatingBadge } from "@/features/m04/feedback/rating";
import type { ReviewChange } from "./finish-lesson-review";

/** Những học viên đã đổi sau khi giáo viên xem, kèm nội dung mới (D13). */
export function FinishLessonChanges({
  changes,
  stopped,
}: {
  changes: readonly ReviewChange[];
  /** Lần xác nhận vừa dừng vì các thay đổi này: đưa focus tới đây. */
  stopped: boolean;
}) {
  const t = useTranslations();
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    if (stopped) box.current?.focus();
  }, [stopped]);
  return (
    <section
      ref={box}
      role="alert"
      tabIndex={-1}
      className="space-y-2 rounded-lg bg-amber-500/10 px-3 py-2.5 text-sm outline-none"
    >
      <div className="text-amber-900 dark:text-amber-200">
        <p className="font-medium">{t("teachFinishReviewTitle")}</p>
        <p>{t("teachFinishReviewHint")}</p>
      </div>
      <ul className="divide-y divide-amber-500/25 border-t border-amber-500/25">
        {changes.map(({ membershipId, name, roster, mark, feedback }) => (
          <li key={membershipId} className="space-y-1.5 py-2 last:pb-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="min-w-0 font-medium [overflow-wrap:anywhere]">
                {name}
              </span>
              {mark ? <StatusBadge status={mark} /> : null}
              {feedback?.rating ? (
                <RatingBadge rating={feedback.rating} />
              ) : null}
            </div>
            {roster ? (
              <p className="text-muted-foreground">
                {t(
                  roster === "added"
                    ? "teachFinishReviewAdded"
                    : "teachFinishReviewRemoved",
                )}
              </p>
            ) : null}
            {feedback ? (
              <>
                <FeedbackTags
                  tags={feedback.tags}
                  customTags={feedback.customTags}
                />
                {feedback.message ? (
                  <p className="[overflow-wrap:anywhere] whitespace-pre-line">
                    {feedback.message}
                  </p>
                ) : null}
                {feedback.ready ? null : (
                  <p className="text-muted-foreground">
                    {t("teachFinishReviewNotSent")}
                  </p>
                )}
              </>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
