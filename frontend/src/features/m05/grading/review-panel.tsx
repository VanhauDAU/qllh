"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Check, MessageCircle } from "lucide-react";
import { Button } from "@qllh/ui/components/button";
import { Textarea } from "@qllh/ui/components/textarea";
import { toast } from "@qllh/ui/components/sonner";
import { cn } from "@qllh/ui/lib/utils";
import { DataPanel } from "@/features/portals/shared/data-panel";
import { apiRequest, useErrorText, useIdempotencyKey } from "@/lib/api-client";
import { fieldStyle, GradeText, type Attempt } from "./resources";

/** Câu trả lời đang soạn; gắn với đúng một đề nghị, không tự chuyển sang cái khác. */
export type ReviewAnswer = {
  disputeId: string | null;
  choice: "keep" | "correct" | null;
  reply: string;
};
export const NO_ANSWER: ReviewAnswer = {
  disputeId: null,
  choice: null,
  reply: "",
};

export const pendingReviews = (data: Attempt) =>
  data.grades.flatMap((grade) =>
    grade.disputes.map((dispute) => ({ ...dispute, grade })),
  );

/**
 * Đề nghị đang được trả lời. Chỉ có một đề nghị thì không bắt chọn; nhưng khi
 * giáo viên đã bắt đầu trả lời mà đề nghị đó mất thì không thế cái khác vào.
 */
export function reviewInFocus(data: Attempt, answer: ReviewAnswer) {
  const reviews = pendingReviews(data);
  const review = answer.disputeId
    ? reviews.find((r) => r.id === answer.disputeId)
    : reviews.length === 1
      ? reviews[0]
      : undefined;
  return { reviews, review, gone: Boolean(answer.disputeId && !review) };
}

export function ReviewPanel({
  data,
  answer,
  setAnswer,
  openCorrection,
  refresh,
  busy,
}: {
  data: Attempt;
  answer: ReviewAnswer;
  setAnswer: (answer: ReviewAnswer) => void;
  /** Mở bản sửa nếu chưa có; trả `false` khi không mở được. */
  openCorrection: () => Promise<boolean>;
  refresh: () => Promise<unknown>;
  busy: boolean;
}) {
  const t = useTranslations(),
    error = useErrorText(),
    key = useIdempotencyKey();
  const [sending, setSending] = useState(false),
    [failure, setFailure] = useState("");
  const { reviews, review, gone } = reviewInFocus(data, answer);
  const returned = data.grades.find((g) => g.state === "RETURNED");
  const config = { mode: data.mode, maxScore: data.maxScore };
  const result = (grade: Attempt["grades"][number]) => (
    <GradeText
      grade={{ ...config, score: grade.score, passed: grade.passed }}
    />
  );
  if (!reviews.length && !gone) return null;

  async function choose(choice: "keep" | "correct") {
    if (!review) return;
    setFailure("");
    if (answer.choice === choice) {
      setAnswer({ ...answer, choice: null });
      return;
    }
    const next = { ...answer, disputeId: review.id, choice };
    if (choice === "keep") {
      setAnswer(next);
      return;
    }
    setSending(true);
    try {
      if (await openCorrection()) setAnswer(next);
    } finally {
      setSending(false);
    }
  }
  async function keep() {
    if (!review || !returned || !answer.reply.trim()) return;
    setSending(true);
    setFailure("");
    const body = { response: answer.reply, currentGradeId: returned.id };
    try {
      const r = await apiRequest(`/api/m05/disputes/${review.id}/keep`, {
        idempotencyKey: key.keyFor([review.id, body]),
        body,
      });
      if (r.ok) {
        toast.success(t("m05GradingReviewKept"));
        setAnswer(NO_ANSWER);
      } else setFailure(error(r.code));
      // Lỗi vì đề nghị đã rút hoặc điểm vừa đổi: cho thấy ngay bản mới nhất.
      if (r.ok || !["NETWORK_ERROR", "INTERNAL_ERROR"].includes(r.code))
        await refresh();
    } finally {
      setSending(false);
    }
  }
  const locked = busy || sending;
  return (
    <DataPanel
      title={
        <span className="flex items-center gap-2">
          <MessageCircle className="size-4 text-primary" />
          {t("m05GradingReview")}
        </span>
      }
    >
      <div className="grid gap-3 p-4">
        {gone && (
          <div role="alert" className="grid gap-2 text-sm">
            <p className="font-medium">{t("m05GradingReviewGone")}</p>
            {answer.reply.trim() && (
              <p className="rounded-lg bg-muted p-2 whitespace-pre-wrap text-muted-foreground wrap-anywhere">
                {answer.reply}
              </p>
            )}
            <Button
              variant="outline"
              className="min-h-11 justify-self-start"
              onClick={() => setAnswer(NO_ANSWER)}
            >
              {t("m05GradingReviewDrop")}
            </Button>
          </div>
        )}
        {reviews.length > 1 && (
          <div
            role="group"
            aria-label={t("m05GradingReviewPick")}
            className="grid gap-2"
          >
            <p className="text-sm font-medium">{t("m05GradingReviewPick")}</p>
            {reviews.map((r) => (
              <Button
                key={r.id}
                variant="outline"
                aria-pressed={r.id === review?.id}
                disabled={locked}
                className={cn(
                  "h-auto min-h-11 justify-start text-left whitespace-normal",
                  r.id === review?.id && "border-primary bg-primary/10",
                )}
                onClick={() => {
                  setFailure("");
                  if (r.id !== review?.id)
                    setAnswer({ ...NO_ANSWER, disputeId: r.id });
                }}
              >
                <span className="min-w-0">
                  <span className="block">
                    {t("m05GradingHistoryItem", {
                      attempt: data.number,
                      number: r.grade.number,
                    })}{" "}
                    · {result(r.grade)}
                  </span>
                  <span className="line-clamp-1 font-normal text-muted-foreground wrap-anywhere">
                    {r.body}
                  </span>
                </span>
              </Button>
            ))}
          </div>
        )}
        {review && (
          <>
            <div className="text-sm">
              <p className="text-muted-foreground">
                {t("m05GradingHistoryItem", {
                  attempt: data.number,
                  number: review.grade.number,
                })}{" "}
                · {result(review.grade)}
              </p>
              {returned && returned.id !== review.grade.id && (
                <p className="text-muted-foreground">
                  {t("m05GradingReviewCurrent")} {result(returned)}
                </p>
              )}
              <p className="mt-1 text-base whitespace-pre-wrap wrap-anywhere">
                {review.body}
              </p>
            </div>
            {data.canWrite && (
              <>
                <div className="grid grid-cols-[repeat(auto-fit,minmax(8rem,1fr))] gap-2">
                  {(["keep", "correct"] as const).map((choice) => (
                    <Button
                      key={choice}
                      variant="outline"
                      aria-pressed={answer.choice === choice}
                      disabled={locked}
                      className={cn(
                        "h-auto min-h-11 whitespace-normal",
                        answer.choice === choice &&
                          "border-primary bg-primary/10",
                      )}
                      onClick={() => void choose(choice)}
                    >
                      {answer.choice === choice && <Check />}
                      {t(
                        choice === "keep"
                          ? "m05GradingKeep"
                          : "m05GradingReviewCorrect",
                      )}
                    </Button>
                  ))}
                </div>
                {answer.choice && (
                  <label className={fieldStyle}>
                    {t("m05GradingReply")}
                    <Textarea
                      value={answer.reply}
                      maxLength={2000}
                      disabled={locked}
                      onChange={(e) =>
                        setAnswer({ ...answer, reply: e.target.value })
                      }
                    />
                  </label>
                )}
                {answer.choice === "keep" && (
                  <Button
                    className="h-auto min-h-11 whitespace-normal"
                    disabled={locked || !answer.reply.trim()}
                    onClick={() => void keep()}
                  >
                    {t("m05GradingKeepSend")}
                  </Button>
                )}
                {answer.choice === "correct" && (
                  <p className="text-sm text-muted-foreground">
                    {t("m05GradingReviewCorrectHint")}
                  </p>
                )}
              </>
            )}
          </>
        )}
        {failure && (
          <p role="alert" className="text-sm text-destructive">
            {failure}
          </p>
        )}
      </div>
    </DataPanel>
  );
}
