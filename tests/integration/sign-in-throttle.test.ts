import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "@qllh/database";
import { M01_LIMITS } from "@qllh/domain";
import { getAuth } from "@qllh/backend/auth";
import {
  checkSignInAllowed,
  clearSignInFailures,
  recordSignInFailure,
  signInThrottleKeys,
} from "@qllh/backend/sign-in-throttle";

/*
 * AT-003: chỉ lần SAI bị đếm; 5 lần/15 phút theo tài khoản, khóa tăng dần khi
 * tái phạm; IP có ngưỡng cao hơn cho mạng dùng chung. Không tạo tài khoản thật.
 */
const suffix = randomUUID().slice(0, 8);
const used: string[] = [];
const email = (name: string) => `it-throttle-${name}-${suffix}@example.invalid`;
const ip = (n: number) => `203.0.113.${n}-${suffix}`;
const track = (mail: string, address: string) => {
  used.push(...signInThrottleKeys(mail, address));
  return { mail, address };
};
const minute = 60_000;

afterAll(async () => {
  await db.rateLimit.deleteMany({ where: { key: { in: used } } });
  await db.$disconnect();
});

describe("per-account failures", () => {
  it("locks after 5 failures, escalates on repeat and never counts successes", async () => {
    const { mail, address } = track(email("acct"), ip(1));
    const t0 = Date.now();
    for (let i = 0; i < M01_LIMITS.signInFailures - 1; i++)
      await recordSignInFailure(mail, address, t0);
    await clearSignInFailures(mail); // đăng nhập đúng xóa bộ đếm
    for (let i = 0; i < M01_LIMITS.signInFailures - 1; i++)
      await recordSignInFailure(mail, address, t0);
    expect(await checkSignInAllowed(mail, address, t0)).toBeNull();

    await recordSignInFailure(mail, address, t0);
    const first = await checkSignInAllowed(mail, address, t0);
    expect(first?.retryAfterSeconds).toBe(15 * 60);
    expect(
      await checkSignInAllowed(mail, address, t0 + 15 * minute + 1),
    ).toBeNull();

    const t1 = t0 + 16 * minute;
    for (let i = 0; i < M01_LIMITS.signInFailures; i++)
      await recordSignInFailure(mail, address, t1);
    const second = await checkSignInAllowed(mail, address, t1);
    expect(second?.retryAfterSeconds).toBe(30 * 60);
  });

  it("does not block other accounts on the same network", async () => {
    const locked = track(email("locked"), ip(2));
    const classmate = track(email("classmate"), ip(2));
    const t0 = Date.now();
    for (let i = 0; i < M01_LIMITS.signInFailures; i++)
      await recordSignInFailure(locked.mail, locked.address, t0);
    expect(
      await checkSignInAllowed(locked.mail, locked.address, t0),
    ).not.toBeNull();
    expect(
      await checkSignInAllowed(classmate.mail, classmate.address, t0),
    ).toBeNull();
  });
});

describe("concurrent failures (AUTH-001)", () => {
  it("counts every simultaneous failure and escalates the lock only once", async () => {
    const { mail, address } = track(email("burst"), ip(5));
    const t0 = Date.now();
    await Promise.all(
      Array.from({ length: M01_LIMITS.signInFailures * 2 }, () =>
        recordSignInFailure(mail, address, t0),
      ),
    );
    const blocked = await checkSignInAllowed(mail, address, t0);
    // Mức tái phạm đầu tiên: 15 phút, không bị nhân đôi vì chạy đồng thời.
    expect(blocked?.retryAfterSeconds).toBe(15 * 60);
  });
});

describe("per-IP failures", () => {
  it("blocks an address only after many failures across accounts", async () => {
    const address = ip(3);
    const t0 = Date.now();
    for (let i = 0; i < M01_LIMITS.signInIpFailures - 1; i++) {
      const { mail } = track(email(`spray-${i}`), address);
      await recordSignInFailure(mail, address, t0);
    }
    const next = track(email("spray-next"), address);
    expect(await checkSignInAllowed(next.mail, address, t0)).toBeNull();
    await recordSignInFailure(next.mail, address, t0);
    expect(await checkSignInAllowed(next.mail, address, t0)).not.toBeNull();
    expect(
      await checkSignInAllowed(next.mail, address, t0 + 15 * minute + 1),
    ).toBeNull();
  });
});

describe("Better Auth sign-in endpoint", () => {
  it("counts wrong passwords and answers with the lock code, same for unknown emails", async () => {
    const { mail, address } = track(email("endpoint"), ip(4));
    const headers = new Headers({ "x-forwarded-for": address });
    const attempt = () =>
      getAuth().api.signInEmail({
        body: { email: mail, password: "sai-mat-khau-123" },
        headers,
      });
    for (let i = 0; i < M01_LIMITS.signInFailures; i++)
      await expect(attempt()).rejects.toMatchObject({
        body: { code: "INVALID_EMAIL_OR_PASSWORD" },
      });
    await expect(attempt()).rejects.toMatchObject({
      body: { code: "SIGN_IN_TEMPORARILY_LOCKED" },
    });
  });
});
