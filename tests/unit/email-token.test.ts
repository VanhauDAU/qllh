// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  emailToken,
  emailTokenFromOutbox,
  emailTokenRef,
} from "../../backend/services/src/m01/shared";

const type = "identity.teacher.activation.requested";

describe("F-01: mã một lần trong email chỉ lưu dạng băm", () => {
  const previous = process.env.BETTER_AUTH_SECRET;
  beforeEach(() => {
    process.env.BETTER_AUTH_SECRET = "unit_test_secret_at_least_32_characters";
  });
  afterEach(() => {
    if (previous === undefined) delete process.env.BETTER_AUTH_SECRET;
    else process.env.BETTER_AUTH_SECRET = previous;
  });

  it("dựng lại đúng mã từ id + phiên bản, không cần lưu mã thô", () => {
    const payload = { provisioningId: "p1", email: "a@b.c", tokenVersion: 1 };
    expect(emailTokenFromOutbox(type, payload)).toBe(emailToken(type, "p1", 1));
    expect(JSON.stringify(payload)).not.toContain(emailToken(type, "p1", 1));
  });

  it("phiên bản, id và loại email khác nhau cho mã khác nhau", () => {
    const base = emailToken(type, "p1", 1);
    expect(emailToken(type, "p1", 2)).not.toBe(base);
    expect(emailToken(type, "p2", 1)).not.toBe(base);
    expect(
      emailToken("identity.role-change.consent.requested", "p1", 1),
    ).not.toBe(base);
    expect(base).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it("không dựng mã cho sự kiện cũ thiếu phiên bản hoặc loại khác", () => {
    expect(emailTokenRef(type, { provisioningId: "p1", token: "raw" })).toBe(
      null,
    );
    expect(emailTokenRef("identity.account.locked", { tokenVersion: 1 })).toBe(
      null,
    );
  });

  it("từ chối khi thiếu khóa bí mật", () => {
    delete process.env.BETTER_AUTH_SECRET;
    expect(() => emailToken(type, "p1", 1)).toThrow(/BETTER_AUTH_SECRET/);
  });
});
