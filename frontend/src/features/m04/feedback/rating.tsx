"use client";
import { useTranslations } from "next-intl";
import {
  feedbackRatings,
  type FeedbackRating,
  type FeedbackState,
} from "@qllh/domain/client";
import type { MessageKey } from "@qllh/i18n";
import { cn } from "@qllh/ui/lib/utils";
import { RATING_FACE } from "./rating-faces";

/** Màu và biểu tượng của 4 mức (Q02) — một nguồn cho mọi màn hình nhận xét. */
export const RATING_STYLE: Record<
  FeedbackRating,
  {
    /** Khuôn mặt nhiều màu (rating-faces.tsx). */
    icon: (props: { className?: string }) => React.ReactElement;
    label: MessageKey;
    /** Viền + nền nhạt + chữ khi được chọn. */
    chosen: string;
    /** Màu đặc (chấm, thanh phân bố, biểu đồ). */
    solid: string;
  }
> = {
  NEEDS_EFFORT: {
    icon: RATING_FACE.NEEDS_EFFORT,
    label: "m04FbRating_NEEDS_EFFORT",
    chosen:
      "border-orange-500/70 bg-orange-500/10 text-orange-800 dark:text-orange-300",
    solid: "bg-orange-500",
  },
  OK: {
    icon: RATING_FACE.OK,
    label: "m04FbRating_OK",
    chosen: "border-sky-500/70 bg-sky-500/10 text-sky-800 dark:text-sky-300",
    solid: "bg-sky-500",
  },
  GREAT: {
    icon: RATING_FACE.GREAT,
    label: "m04FbRating_GREAT",
    chosen:
      "border-emerald-500/70 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300",
    solid: "bg-emerald-500",
  },
  EXCELLENT: {
    icon: RATING_FACE.EXCELLENT,
    label: "m04FbRating_EXCELLENT",
    chosen:
      "border-violet-500/70 bg-violet-500/10 text-violet-800 dark:text-violet-300",
    solid: "bg-violet-500",
  },
};

export function RatingBadge({
  rating,
  className,
}: {
  rating: FeedbackRating;
  className?: string;
}) {
  const t = useTranslations();
  const style = RATING_STYLE[rating];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap",
        style.chosen,
        className,
      )}
    >
      <style.icon className="size-4" />
      {t(style.label)}
    </span>
  );
}

/** Góc bung của các tia khi chọn một mức (hoạt họa ở rating-motion.css). */
const SPARKS = [0, 45, 90, 135, 180, 225, 270, 315];

/**
 * Bốn mức dạng nút lớn (dễ chạm trên điện thoại): 2 cột trên màn hẹp, 4 cột
 * từ `sm`. Bấm lại mức đang chọn để bỏ chọn.
 */
export function RatingPicker({
  value,
  onChange,
  disabled,
  label,
}: {
  value: FeedbackRating | null;
  onChange: (rating: FeedbackRating | null) => void;
  disabled?: boolean;
  label: string;
}) {
  const t = useTranslations();
  return (
    <div
      role="radiogroup"
      aria-label={label}
      data-has-value={value !== null}
      className="grid grid-cols-2 gap-2 sm:grid-cols-4"
    >
      {feedbackRatings.map((rating) => {
        const style = RATING_STYLE[rating];
        const chosen = value === rating;
        return (
          <button
            key={rating}
            type="button"
            role="radio"
            aria-checked={chosen}
            disabled={disabled}
            data-rating={rating}
            data-chosen={chosen}
            onClick={() => onChange(chosen ? null : rating)}
            className={cn(
              "fb-rate flex min-h-14 items-center justify-center gap-2 rounded-xl border-2 px-3 py-2 text-sm font-medium sm:min-h-24 sm:flex-col sm:gap-1.5",
              "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60",
              chosen
                ? style.chosen
                : "border-transparent bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            <span aria-hidden className="fb-rate-icon">
              <style.icon className="size-8 sm:size-10" />
              {/* Tia bung ra mỗi lần chọn (gắn lại khi chọn lại). */}
              {chosen
                ? SPARKS.map((angle, i) => (
                    <span
                      key={angle}
                      className="fb-rate-spark"
                      style={
                        {
                          "--a": `${angle}deg`,
                          "--d": `${i % 2 ? 18 : 26}px`,
                        } as React.CSSProperties
                      }
                    />
                  ))
                : null}
            </span>
            {t(style.label)}
          </button>
        );
      })}
    </div>
  );
}

/** Màu chấm trạng thái (danh sách học viên, chip trên điện thoại). */
export const STATE_DOT: Record<FeedbackState, string> = {
  EMPTY: "bg-muted-foreground/30",
  DRAFT: "bg-amber-500",
  READY: "bg-sky-500",
  SENT: "bg-emerald-500",
  CHANGED: "bg-orange-500",
};

export function FeedbackStateBadge({
  state,
  className,
}: {
  state: FeedbackState;
  className?: string;
}) {
  const t = useTranslations();
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 text-xs whitespace-nowrap text-muted-foreground",
        className,
      )}
    >
      <span
        aria-hidden
        className={cn("size-2 rounded-full", STATE_DOT[state])}
      />
      {t(`m04FbState_${state}`)}
    </span>
  );
}

/** Thẻ nhanh và nhãn tự do đã chọn, ở dạng chỉ đọc. */
export function FeedbackTags({
  tags,
  customTags,
}: {
  tags: readonly string[];
  customTags: readonly string[];
}) {
  const t = useTranslations();
  if (!tags.length && !customTags.length) return null;
  return (
    <ul className="flex flex-wrap gap-1.5">
      {tags.map((tag) => (
        <li
          key={tag}
          className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium"
        >
          {t(`m04FeedbackTag_${tag}` as MessageKey)}
        </li>
      ))}
      {customTags.map((tag) => (
        <li
          key={`c:${tag}`}
          className="rounded-full border border-dashed px-2.5 py-1 text-xs"
        >
          {tag}
        </li>
      ))}
    </ul>
  );
}
