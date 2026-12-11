/**
 * Schema nhận xét theo buổi (ADR 0013). Hằng số và hàm thuần ở
 * `m04-feedback-rules.ts`.
 */
import { z } from "zod";
import {
  FEEDBACK_LIMITS,
  FEEDBACK_TAGS,
  feedbackRatings,
} from "./m04-feedback-rules";

export * from "./m04-feedback-rules";

export const feedbackRatingSchema = z.enum(feedbackRatings);

const customTag = z.string().trim().min(1).max(FEEDBACK_LIMITS.customTagMax);

/** Bản nháp của một học viên (tự lưu). */
export const feedbackDraftSchema = z
  .object({
    rating: feedbackRatingSchema.nullable(),
    tags: z.array(z.string().min(1).max(40)).max(6).default([]),
    customTags: z
      .array(customTag)
      .max(FEEDBACK_LIMITS.customTagsMax)
      .default([]),
    message: z.string().max(FEEDBACK_LIMITS.messageMax).default(""),
    /** 0 khi chưa có dòng nhận xét. */
    expectedVersion: z.number().int().min(0),
  })
  .superRefine((value, ctx) => {
    const allowed: readonly string[] = value.rating
      ? FEEDBACK_TAGS[value.rating]
      : [];
    value.tags.forEach((tag, index) => {
      if (!allowed.includes(tag))
        ctx.addIssue({
          code: "custom",
          path: ["tags", index],
          message: "TAG_NOT_IN_RATING",
        });
    });
    const seen = new Set<string>();
    value.customTags.forEach((tag, index) => {
      const key = tag.trim().toLocaleLowerCase();
      if (seen.has(key))
        ctx.addIssue({
          code: "custom",
          path: ["customTags", index],
          message: "DUPLICATE_TAG",
        });
      seen.add(key);
    });
  });
export type FeedbackDraftInput = z.input<typeof feedbackDraftSchema>;

/** Gửi: danh sách học viên, hoặc mọi bản Sẵn sàng/Có sửa chưa gửi của buổi. */
export const feedbackSendSchema = z.union([
  z.object({
    membershipIds: z
      .array(z.string().min(1).max(40))
      .min(1)
      .max(FEEDBACK_LIMITS.sendBatchMax),
  }),
  z.object({ all: z.literal(true) }),
]);
