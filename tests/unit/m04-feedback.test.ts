import { describe, expect, it } from "vitest";
import {
  FEEDBACK_LIMITS,
  FEEDBACK_TAGS,
  feedbackDraftSchema,
  feedbackRatings,
  feedbackSendSchema,
  feedbackSendable,
  feedbackState,
  ratingScore,
} from "@qllh/domain";
import { messages } from "@qllh/i18n";
import {
  FEEDBACK_INBOX_HREF,
  feedbackHref,
} from "../../frontend/src/features/m04/feedback/links";

const empty = { rating: null, tags: [], customTags: [], message: "" };

describe("nhận xét theo buổi — quy tắc (ADR 0013, Q01/Q02)", () => {
  it("điểm 1–4 theo thứ tự mức", () => {
    expect(feedbackRatings.map(ratingScore)).toEqual([1, 2, 3, 4]);
  });

  it("thẻ nhanh phải thuộc đúng mức đã chọn", () => {
    expect(
      feedbackDraftSchema.safeParse({
        rating: "GREAT",
        tags: ["active", "teamwork"],
        expectedVersion: 0,
      }).success,
    ).toBe(true);
    expect(
      feedbackDraftSchema.safeParse({
        rating: "OK",
        tags: ["active"],
        expectedVersion: 0,
      }).success,
    ).toBe(false);
    // Chưa chọn mức thì không có thẻ nhanh.
    expect(
      feedbackDraftSchema.safeParse({
        rating: null,
        tags: ["steady"],
        expectedVersion: 0,
      }).success,
    ).toBe(false);
  });

  it("giới hạn nhãn tự do, lời nhắn và nhãn trùng", () => {
    const tooMany = Array.from(
      { length: FEEDBACK_LIMITS.customTagsMax + 1 },
      (_, i) => `nhãn ${i}`,
    );
    expect(
      feedbackDraftSchema.safeParse({
        rating: "OK",
        customTags: tooMany,
        expectedVersion: 1,
      }).success,
    ).toBe(false);
    expect(
      feedbackDraftSchema.safeParse({
        rating: "OK",
        customTags: ["Chăm chỉ", "chăm chỉ"],
        expectedVersion: 1,
      }).success,
    ).toBe(false);
    expect(
      feedbackDraftSchema.safeParse({
        rating: "OK",
        message: "a".repeat(FEEDBACK_LIMITS.messageMax + 1),
        expectedVersion: 1,
      }).success,
    ).toBe(false);
  });

  it("gửi: từng học viên kèm phiên bản đã xem, không gửi trùng hay gửi gộp", () => {
    const ok = (value: unknown) => feedbackSendSchema.safeParse(value).success;
    const item = { membershipId: "m1", expectedVersion: 2 };
    expect(ok({ items: [item] })).toBe(true);
    expect(ok({ items: [item, item] })).toBe(false);
    expect(ok({ items: [{ membershipId: "m1" }] })).toBe(false);
    expect(ok({ items: [] })).toBe(false);
    expect(ok({ all: true })).toBe(false);
    expect(ok({ membershipIds: ["m1"] })).toBe(false);
  });

  it("trạng thái suy ra: Chưa nhận xét → Nháp → Sẵn sàng → Đã gửi → Có sửa", () => {
    expect(feedbackState(empty, null)).toBe("EMPTY");
    expect(feedbackState({ ...empty, message: "Tốt" }, null)).toBe("DRAFT");
    const ready = { ...empty, rating: "GREAT" as const, tags: ["active"] };
    expect(feedbackState(ready, null)).toBe("READY");
    const sent = { ...ready, sentAt: "2026-12-10T10:00:00Z" };
    expect(feedbackState(ready, sent)).toBe("SENT");
    expect(feedbackState({ ...ready, message: "Sửa" }, sent)).toBe("CHANGED");
  });

  it("chỉ gửi được bản có mức và chưa trùng bản đã gửi", () => {
    expect(feedbackSendable("READY", "OK")).toBe(true);
    expect(feedbackSendable("CHANGED", "OK")).toBe(true);
    expect(feedbackSendable("SENT", "OK")).toBe(false);
    expect(feedbackSendable("DRAFT", null)).toBe(false);
    // Đã gửi rồi bỏ mức: không gửi bản rỗng mức.
    expect(feedbackSendable("CHANGED", null)).toBe(false);
  });

  it("mỗi mức có 6 thẻ, không trùng mã, đủ bản dịch vi/en/zh-CN", () => {
    const all = feedbackRatings.flatMap((rating) => [...FEEDBACK_TAGS[rating]]);
    for (const rating of feedbackRatings)
      expect(FEEDBACK_TAGS[rating]).toHaveLength(6);
    expect(new Set(all).size).toBe(all.length);
    for (const locale of ["vi", "en", "zh-CN"] as const)
      for (const tag of all)
        expect(
          (messages[locale] as Record<string, string>)[`m04FeedbackTag_${tag}`],
          `${locale}:${tag}`,
        ).toBeTruthy();
  });
});

describe("nhận xét — một lối vào duy nhất (luồng chuẩn)", () => {
  it("tab Nhận xét của lớp, kèm buổi và học viên", () => {
    expect(feedbackHref("c1")).toBe("/giaovien/lop-hoc/c1?tab=nhan-xet");
    expect(feedbackHref("c1", "l1")).toBe(
      "/giaovien/lop-hoc/c1?tab=nhan-xet&buoi=l1",
    );
    expect(feedbackHref("c1", "l1", "m1")).toBe(
      "/giaovien/lop-hoc/c1?tab=nhan-xet&buoi=l1&hv=m1",
    );
    // Không có buổi thì bỏ qua học viên.
    expect(feedbackHref("c1", undefined, "m1")).toBe(
      "/giaovien/lop-hoc/c1?tab=nhan-xet",
    );
    expect(FEEDBACK_INBOX_HREF).toBe("/giaovien/nhan-xet");
  });
});
