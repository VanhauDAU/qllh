import { describe, expect, it } from "vitest";
import { messages } from "../../../frontend/i18n/src/index";
import { realtimeMessages } from "../../../frontend/i18n/src/realtime";
import {
  messageKey,
  NOTIFICATION_KINDS,
  REALTIME_TOPICS,
  strongestTone,
  topicsForKind,
} from "../../../frontend/src/features/realtime/catalog";

describe("realtime notification catalog", () => {
  it("has a translated message for every kind in vi, en and zh-CN", () => {
    for (const kind of Object.keys(NOTIFICATION_KINDS))
      for (const locale of ["vi", "en", "zh-CN"] as const)
        expect(
          messages[locale][messageKey(kind) as keyof typeof messages.vi],
          `${locale}:${kind}`,
        ).toBeTruthy();
  });

  it("keeps the same keys in every locale for the new realtime strings", () => {
    const vi = Object.keys(realtimeMessages.vi).sort();
    expect(Object.keys(realtimeMessages.en).sort()).toEqual(vi);
    expect(Object.keys(realtimeMessages["zh-CN"]).sort()).toEqual(vi);
  });

  it("covers the kinds the notification writers emit", () => {
    // Đại diện mỗi nhóm (M02, M03 lịch/học viên/điểm danh, M04, tích hợp).
    for (const kind of [
      "application_new",
      "invitation_declined",
      "lesson_starting_soon",
      "request_submitted_pause",
      "request_rejected_withdraw",
      "absence_submitted",
      "dispute_resolved_changed",
      "journal_schedule_failed",
      "quota_100",
      "google_reconnect_required",
    ])
      expect(Object.hasOwn(NOTIFICATION_KINDS, kind), kind).toBe(true);
  });

  it("always refreshes the bell and only uses known topics", () => {
    for (const kind of Object.keys(NOTIFICATION_KINDS)) {
      const topics = topicsForKind(kind);
      expect(topics[0]).toBe("notifications");
      for (const topic of topics) expect(REALTIME_TOPICS).toContain(topic);
    }
    expect(topicsForKind("absence_submitted")).toContain("absences");
    expect(topicsForKind("future_kind")).toEqual(["notifications"]);
    expect(messageKey("future_kind")).toBe("m02AdmissionsNotifyGeneric");
    // Không nhầm thuộc tính của Object.prototype là một loại thông báo.
    expect(messageKey("toString")).toBe("m02AdmissionsNotifyGeneric");
  });

  it("picks the strongest tone of a burst", () => {
    expect(strongestTone([])).toBe("silent");
    expect(strongestTone(["info", "positive"])).toBe("positive");
    expect(strongestTone(["positive", "important", "info"])).toBe("important");
    expect(strongestTone(["important", "negative"])).toBe("negative");
  });
});
