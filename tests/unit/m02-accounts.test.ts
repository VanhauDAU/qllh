import { describe, expect, it } from "vitest";
import { credentialReissueSchema, studentProvisionSchema } from "@qllh/domain";
import {
  firstLoginSchema,
  generateTemporaryPassword,
  passwordWeakReason,
  TEMP_PASSWORD_AMBIGUOUS,
} from "@qllh/domain/server";
import { classCredentialsCsv } from "@qllh/services";

describe("M02 student accounts (ADR 0009)", () => {
  it("generates readable temporary passwords that pass the password policy", () => {
    const seen = new Set<string>();
    for (let index = 0; index < 50; index += 1) {
      const password = generateTemporaryPassword();
      expect(password).toMatch(/^[A-Z][a-z]{3}-[2-9]{4}-[a-z]{4}$/);
      expect(password).toHaveLength(14);
      for (const char of TEMP_PASSWORD_AMBIGUOUS)
        expect(password).not.toContain(char);
      expect(passwordWeakReason(password)).toBeNull();
      seen.add(password);
    }
    expect(seen.size).toBe(50);
  });

  it("caps a provisioning batch at 20 recipients and emails by default", () => {
    const one = studentProvisionSchema.parse({
      recipients: [{ email: "An@Example.com" }],
    });
    expect(one.sendEmail).toBe(true);
    expect(one.recipients[0]!.email).toBe("an@example.com");
    expect(
      studentProvisionSchema.safeParse({
        recipients: Array.from({ length: 21 }, (_, i) => ({
          email: `hv${i}@example.com`,
        })),
      }).success,
    ).toBe(false);
    expect(credentialReissueSchema.parse({}).sendEmail).toBe(true);
  });

  it("validates the first-login form", () => {
    const valid = {
      newPassword: "Ngay-mai-di-hoc-2026",
      name: "Nguyễn Văn An",
      phoneE164: "0901 234 567",
      locale: "zh-CN",
      timezone: "Asia/Ho_Chi_Minh",
    };
    const parsed = firstLoginSchema.parse(valid);
    expect(parsed.phoneE164).toBe("+84901234567");
    expect(firstLoginSchema.safeParse({ ...valid, name: "A" }).success).toBe(
      false,
    );
    expect(firstLoginSchema.safeParse({ ...valid, locale: "fr" }).success).toBe(
      false,
    );
    expect(
      firstLoginSchema.safeParse({ ...valid, timezone: "Mars/Base" }).success,
    ).toBe(false);
  });

  it("exports credentials as Excel-safe CSV", () => {
    const csv = classCredentialsCsv(
      [
        {
          userId: "u1",
          studentCode: "HV001",
          name: '=HYPERLINK("x")',
          email: "an@example.com",
          state: "ACTIVE",
          password: "Abcd-2345-wxyz",
          issuedAt: "2026-12-10T01:00:00.000Z",
          expiresAt: "2026-12-17T01:00:00.000Z",
          reissuable: true,
        },
        {
          userId: "u2",
          studentCode: null,
          name: "Bình",
          email: "binh@example.com",
          state: "CHANGED",
          password: null,
          issuedAt: "2026-12-10T01:00:00.000Z",
          expiresAt: "2026-12-17T01:00:00.000Z",
          reissuable: false,
        },
      ],
      "https://qllh.example/login",
    );
    expect(csv.startsWith("﻿")).toBe(true);
    expect(csv).toContain('"\'=HYPERLINK(""x"")"');
    expect(csv).toContain("Abcd-2345-wxyz");
    expect(csv).toContain("2026-12-17 01:00");
    expect(csv.split("\r\n").filter(Boolean)).toHaveLength(3);
  });
});
