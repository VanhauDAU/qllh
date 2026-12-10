import { describe, expect, it } from "vitest";
import {
  canTransitionUserStatus,
  M01_LIMITS,
  normalizeEmail,
  normalizePhone,
  profileInputSchema,
  provisionTeacherSchema,
  quotaState,
  workspaceSlugSchema,
} from "@qllh/domain";
import { passwordWeakReason } from "@qllh/domain/server";

describe("M01 identity rules", () => {
  it("normalizes email and Vietnamese phone numbers", () => {
    expect(normalizeEmail("  Hau@Example.COM ")).toBe("hau@example.com");
    expect(normalizePhone("090 123 4567")).toBe("+84901234567");
  });

  it("enforces the 8–24 password policy and the common-password list", () => {
    expect(passwordWeakReason("abc1234")).toBe("PASSWORD_TOO_SHORT");
    expect(passwordWeakReason("12345678")).toBe("PASSWORD_TOO_COMMON");
    expect(passwordWeakReason("Password123")).toBe("PASSWORD_TOO_COMMON");
    expect(passwordWeakReason("a".repeat(25))).toBe("PASSWORD_TOO_LONG");
    expect(passwordWeakReason("hau2024!")).toBeNull();
    expect(passwordWeakReason("a".repeat(24))).toBeNull();
  });

  it("keeps account state transitions explicit", () => {
    expect(canTransitionUserStatus("PENDING_ACTIVATION", "ACTIVE")).toBe(true);
    expect(canTransitionUserStatus("ACTIVE", "DELETED")).toBe(false);
    expect(canTransitionUserStatus("LOCKED", "ACTIVE")).toBe(true);
  });
});

describe("M01 workspace and profile rules", () => {
  it("blocks reserved or malformed slugs", () => {
    expect(workspaceSlugSchema.safeParse("my-class").success).toBe(true);
    expect(workspaceSlugSchema.safeParse("admin").success).toBe(false);
    expect(workspaceSlugSchema.safeParse("-bad-").success).toBe(false);
  });

  it("defaults teacher storage to five decimal GB (STORAGE-012)", () => {
    const value = provisionTeacherSchema.parse({
      name: "Nguyễn Văn A",
      email: "Teacher@Example.com",
      phoneE164: "0901234567",
      workspaceName: "Lớp Hoa",
      workspaceSlug: "lop-hoa",
    });
    expect(value.email).toBe("teacher@example.com");
    expect(value.storageBytes).toBe(M01_LIMITS.workspaceStorageBytes);
    expect(M01_LIMITS.workspaceStorageBytes).toBe(5_000_000_000n);
    expect(M01_LIMITS.avatarBytes).toBe(5_000_000);
  });

  it("calculates quota warning thresholds with reservations", () => {
    expect(quotaState(79n, 1n, 100n)).toBe("WARNING_80");
    expect(quotaState(85n, 5n, 100n)).toBe("WARNING_90");
    expect(quotaState(95n, 5n, 100n)).toBe("FULL");
  });

  it("accepts three locales and rejects future birth dates", () => {
    const base = {
      name: "王小明",
      phoneE164: "+84901234567",
      chineseName: "Wáng Xiǎomíng",
      locale: "en",
      timezone: "Asia/Ho_Chi_Minh",
      theme: "SYSTEM",
    };
    expect(profileInputSchema.safeParse(base).success).toBe(true);
    expect(
      profileInputSchema.safeParse({ ...base, birthDate: "2999-01-01" })
        .success,
    ).toBe(false);
  });
});
