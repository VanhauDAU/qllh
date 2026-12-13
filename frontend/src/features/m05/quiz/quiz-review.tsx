"use client";

import type { ReactNode } from "react";
import { Check, Minus, X } from "lucide-react";
import type { PublicQuiz } from "@qllh/domain";
import { cn } from "@qllh/ui/lib/utils";
import { useQuizLabels } from "./labels";

type Question = PublicQuiz["questions"][number];

/** Kết quả một câu: đúng (đủ điểm), sai (0), một phần, hoặc chờ chấm tay. */
export function ReviewBadge({
  points,
  max,
  unanswered = false,
}: {
  points: number | null | undefined;
  max: number;
  unanswered?: boolean;
}) {
  const t = useQuizLabels();
  const score = points == null ? null : `${points / 100}/${max / 100}`;
  const tone =
    points == null
      ? "pending"
      : points >= max
        ? "correct"
        : points <= 0
          ? "wrong"
          : "partial";
  const Icon = { correct: Check, wrong: X, partial: Minus, pending: null }[
    tone
  ];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium tabular-nums",
        {
          correct:
            "bg-emerald-100 text-emerald-800 dark:bg-emerald-400/15 dark:text-emerald-200",
          wrong: "bg-red-100 text-red-800 dark:bg-red-400/15 dark:text-red-200",
          partial:
            "bg-amber-100 text-amber-900 dark:bg-amber-400/15 dark:text-amber-100",
          pending: "bg-muted text-muted-foreground",
        }[tone],
      )}
    >
      {Icon && <Icon className="size-3.5" aria-hidden />}
      {tone === "pending"
        ? t.manualPending
        : unanswered
          ? `${t.missing} · ${score}`
          : `${
              {
                correct: t.reviewCorrect,
                wrong: t.reviewWrong,
                partial: t.reviewPartial,
              }[tone]
            } · ${score}`}
    </span>
  );
}

/** Khung đáp án/lời giải/nhận xét dưới một câu khi xem lại. */
export function ReviewNote({
  solution,
  explanation,
  feedback,
}: {
  question?: Question;
  solution?: string;
  explanation?: ReactNode;
  feedback?: string;
}) {
  const t = useQuizLabels();
  if (!solution && !explanation && !feedback) return null;
  return (
    <div className="grid gap-2 rounded-lg border bg-muted/30 p-3 text-sm">
      {solution && (
        <p className="wrap-anywhere">
          <span className="font-medium">{t.solution}: </span>
          {solution}
        </p>
      )}
      {explanation}
      {feedback && (
        <div className="grid gap-0.5">
          <span className="font-medium">{t.teacherFeedback}</span>
          <p className="whitespace-pre-wrap wrap-anywhere">{feedback}</p>
        </div>
      )}
    </div>
  );
}
