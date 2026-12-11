/**
 * Nhận xét theo buổi (ADR 0013, docs/02-tong-quan/m04-nhan-xet-chuong-trinh-thiet-ke.md
 * mục 3, Q01/Q02). Phần thuần (không zod) dùng chung cho service và giao diện
 * (`@qllh/domain/client`); schema zod ở `m04-feedback.ts`.
 */
export const feedbackRatings = [
  "NEEDS_EFFORT",
  "OK",
  "GREAT",
  "EXCELLENT",
] as const;
export type FeedbackRating = (typeof feedbackRatings)[number];

/** Quy điểm 1–4 cho Tiến độ (Q02). */
export function ratingScore(rating: FeedbackRating) {
  return feedbackRatings.indexOf(rating) + 1;
}

export const FEEDBACK_LIMITS = {
  customTagsMax: 5,
  customTagMax: 40,
  messageMax: 2000,
  /** Gửi một lần tối đa (một lớp). */
  sendBatchMax: 200,
} as const;

/**
 * Thẻ nhanh theo mức — mã cố định, giao diện dịch bằng khóa
 * `m04FeedbackTag_<mã>`. Đổi danh sách phải thêm bản dịch vi/en/zh-CN.
 */
export const FEEDBACK_TAGS = {
  NEEDS_EFFORT: [
    "needs_focus",
    "needs_homework",
    "needs_participation",
    "needs_review",
    "needs_punctuality",
    "needs_practice",
  ],
  OK: [
    "steady",
    "tasks_done",
    "good_attitude",
    "basics_understood",
    "some_participation",
    "keep_practicing",
  ],
  GREAT: [
    "active",
    "good_progress",
    "clear_pronunciation",
    "teamwork",
    "creative",
    "homework_done",
  ],
  EXCELLENT: [
    "outstanding",
    "leader",
    "full_marks",
    "excellent_pronunciation",
    "inspiring",
    "fast_learner",
  ],
} as const satisfies Record<FeedbackRating, readonly string[]>;

export type FeedbackTag = (typeof FEEDBACK_TAGS)[FeedbackRating][number];

export type FeedbackContent = {
  rating: FeedbackRating | null;
  tags: readonly string[];
  customTags: readonly string[];
  message: string;
};

export type FeedbackState =
  /** Chưa có gì. */
  | "EMPTY"
  /** Có nội dung nhưng chưa chọn mức. */
  | "DRAFT"
  /** Có mức, chưa gửi lần nào. */
  | "READY"
  /** Bản nháp trùng bản đã gửi. */
  | "SENT"
  /** Đã gửi nhưng sau đó có sửa chưa gửi lại. */
  | "CHANGED";

const sameList = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((value, index) => value === b[index]);

/** Trạng thái suy ra (thiết kế 3.1) — một hàm cho service và giao diện. */
export function feedbackState(
  draft: FeedbackContent,
  sent: (FeedbackContent & { sentAt: Date | string | null }) | null,
): FeedbackState {
  const hasContent =
    draft.rating !== null ||
    draft.tags.length > 0 ||
    draft.customTags.length > 0 ||
    draft.message.trim().length > 0;
  if (sent?.sentAt) {
    const same =
      draft.rating === sent.rating &&
      sameList(draft.tags, sent.tags) &&
      sameList(draft.customTags, sent.customTags) &&
      draft.message === sent.message;
    return same ? "SENT" : "CHANGED";
  }
  if (!hasContent) return "EMPTY";
  return draft.rating ? "READY" : "DRAFT";
}

/** Bản có thể gửi: có mức và chưa trùng bản đã gửi. */
export function feedbackSendable(state: FeedbackState, rating: unknown) {
  return Boolean(rating) && (state === "READY" || state === "CHANGED");
}
