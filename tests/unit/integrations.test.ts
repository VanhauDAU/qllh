import { describe, expect, it } from "vitest";
import {
  GOOGLE_INTEGRATION_SCOPES,
  GOOGLE_MEET_SCOPE,
  INTEGRATION_MEET_PER_HOUR_BOUNDS,
  INTEGRATION_SETTING_DEFAULTS,
  integrationConnectSchema,
  integrationErrorCodes,
  isGoogleMeetUri,
  isMeetSpaceName,
  isSafeReturnTo,
  meetLinkCommandSchema,
} from "@qllh/domain";
import { messages } from "@qllh/i18n";

/* Tích hợp Google Meet giai đoạn 1: quy tắc domain thuần (thiết kế mục 10). */
describe("Google Meet domain", () => {
  it("xin đúng phạm vi tối thiểu (GM-D03)", () => {
    expect(GOOGLE_INTEGRATION_SCOPES).toContain(GOOGLE_MEET_SCOPE);
    expect(GOOGLE_INTEGRATION_SCOPES.join(" ")).not.toMatch(
      /calendar|drive|gmail/,
    );
  });

  it.each([
    ["/giaovien", true],
    ["/giaovien/workspace?tab=integrations", true],
    ["/giaovien/lop/abc#x", true],
    ["/giaovienx", false],
    ["/hocvien", false],
    ["//evil.example", false],
    ["/giaovien//evil.example", false],
    ["/giaovien\\evil", false],
    ["https://evil.example/giaovien", false],
    ["/giaovien/\nx", false],
    [`/giaovien/${"a".repeat(300)}`, false],
  ])("returnTo %j an toàn: %s", (value, ok) => {
    expect(isSafeReturnTo(value)).toBe(ok);
  });

  it("returnTo mặc định về thẻ Tích hợp", () => {
    expect(integrationConnectSchema.parse({})).toEqual({
      returnTo: "/giaovien/workspace?tab=integrations",
      popup: false,
    });
  });

  it("chỉ nhận link https://meet.google.com và tên phòng spaces/…", () => {
    expect(isGoogleMeetUri("https://meet.google.com/abc-defg-hij")).toBe(true);
    expect(isGoogleMeetUri("http://meet.google.com/abc")).toBe(false);
    expect(isGoogleMeetUri("https://meet.google.com.evil.example/abc")).toBe(
      false,
    );
    expect(isGoogleMeetUri(42)).toBe(false);
    expect(isMeetSpaceName("spaces/AbC_1-2")).toBe(true);
    expect(isMeetSpaceName("spaces/../x")).toBe(false);
    expect(isMeetSpaceName("conferenceRecords/x")).toBe(false);
  });

  it("lệnh tạo link cần version; replace mặc định false", () => {
    expect(meetLinkCommandSchema.parse({ version: 3 })).toEqual({
      version: 3,
      replace: false,
    });
    expect(() => meetLinkCommandSchema.parse({})).toThrow();
  });

  it("cờ mặc định tắt, giới hạn mỗi giờ nằm trong biên", () => {
    expect(
      INTEGRATION_SETTING_DEFAULTS["integrations.google_meet_enabled"],
    ).toBe(false);
    const perHour =
      INTEGRATION_SETTING_DEFAULTS["integrations.meet_create_per_hour"];
    expect(perHour).toBeGreaterThanOrEqual(INTEGRATION_MEET_PER_HOUR_BOUNDS[0]);
    expect(perHour).toBeLessThanOrEqual(INTEGRATION_MEET_PER_HOUR_BOUNDS[1]);
  });

  it("mọi mã lỗi tích hợp có bản dịch vi/en/zh-CN", () => {
    for (const locale of ["vi", "en", "zh-CN"] as const)
      for (const code of integrationErrorCodes)
        expect(Object.keys(messages[locale])).toContain(`err_${code}`);
  });

  it("thông báo tích hợp có bản dịch", () => {
    for (const locale of ["vi", "en", "zh-CN"] as const)
      for (const kind of ["lesson_link_updated", "google_reconnect_required"])
        expect(Object.keys(messages[locale])).toContain(
          `integrationNotify_${kind}`,
        );
  });
});
