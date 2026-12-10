import { describe, expect, it } from "vitest";
import {
  checkFeePolicy,
  defaultFeeChoice,
  effectiveDueDays,
  packagePrice,
  resolveFeeChoice,
  storedFeePolicy,
  type FeePolicy,
} from "@qllh/domain/client";

const session: FeePolicy = {
  unit: "SESSION",
  timing: "PREPAID",
  cycle: "END_OF_MONTH",
  cycleSessions: null,
  packages: [
    { sessions: 10, discountPercent: 5, name: "" },
    { sessions: 20, discountPercent: 10, name: "Gói lớn" },
  ],
  renewAtRemaining: 2,
  absence: "NOT_CHARGED",
  dueDays: null,
};

describe("M02 tuition policy (Q15)", () => {
  it("keeps only the keys of the chosen unit and drops inapplicable values", () => {
    expect(
      checkFeePolicy({
        unit: "WEEK",
        timing: "PREPAID",
        dueDays: 9,
        packages: [{ sessions: 1 }],
      }).value,
    ).toEqual({ unit: "WEEK", timing: "PREPAID", dueDays: null });
    expect(
      checkFeePolicy({ unit: "HOUR", cycle: "EVERY_N_SESSIONS" }).issues,
    ).toEqual([{ path: "cycleSessions", code: "REQUIRED" }]);
    expect(
      checkFeePolicy({ unit: "MONTH", dueDays: 61 }).issues,
    ).toContainEqual({ path: "dueDays", code: "OUT_OF_RANGE" });
  });

  it("validates instalments by lesson", () => {
    const ok = checkFeePolicy({
      unit: "COURSE",
      installment: { mode: "BY_LESSON", lessons: [1, 9, 17] },
    });
    expect(ok.issues).toEqual([]);
    expect(
      checkFeePolicy({
        unit: "COURSE",
        installment: { mode: "BY_LESSON", lessons: [2, 9] },
      }).issues,
    ).toContainEqual({ path: "installment.lessons.0", code: "LESSON_FIRST" });
    expect(
      checkFeePolicy({
        unit: "COURSE",
        installment: { mode: "BY_LESSON", lessons: [1] },
      }).issues,
    ).toContainEqual({ path: "installment.lessons", code: "REQUIRED" });
  });

  it("prices packages with the discount, rounding to the dong", () => {
    expect(packagePrice(200_000n, session.packages[0]!)).toBe(1_900_000n);
    expect(packagePrice("150001", { sessions: 3, discountPercent: 33 })).toBe(
      301_502n,
    );
  });

  it("resolves the student's choice against the policy", () => {
    expect(defaultFeeChoice(session)).toEqual({
      plan: "PACKAGE",
      packageIndex: 0,
    });
    expect(
      resolveFeeChoice(session, { plan: "PACKAGE", packageIndex: 1 }),
    ).toEqual({ plan: "PACKAGE", packageIndex: 1 });
    expect(
      resolveFeeChoice(session, { plan: "PACKAGE", packageIndex: 2 }),
    ).toBeUndefined();
    expect(resolveFeeChoice(session, { plan: "POSTPAID" })).toEqual({
      plan: "POSTPAID",
    });
    const course: FeePolicy = {
      unit: "COURSE",
      installment: { mode: "BY_LESSON", lessons: [1, 9] },
    };
    expect(resolveFeeChoice(course, { plan: "INSTALLMENTS" })).toEqual({
      plan: "INSTALLMENTS",
      count: 2,
    });
    expect(
      resolveFeeChoice(course, { plan: "INSTALLMENTS", count: 3 }),
    ).toBeUndefined();
    expect(
      resolveFeeChoice(
        { unit: "COURSE", installment: { mode: "MONTHLY" } },
        { plan: "INSTALLMENTS", count: 13 },
      ),
    ).toBeUndefined();
    expect(
      resolveFeeChoice(
        {
          unit: "MONTH",
          timing: "POSTPAID",
          period: "CALENDAR",
          dueDays: null,
        },
        null,
      ),
    ).toBeNull();
  });

  it("falls back to the default policy for broken stored data", () => {
    expect(storedFeePolicy({ unit: "SESSION" }, "HOUR")).toEqual({
      unit: "HOUR",
      cycle: "END_OF_MONTH",
      cycleSessions: null,
      dueDays: null,
    });
    expect(effectiveDueDays(session)).toBe(5);
  });
});
