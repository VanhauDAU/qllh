import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createSessionLimitChallenge,
  resolveSessionLimitChallenge,
} from "@qllh/backend/m01";
import { checkSignInAllowed } from "@qllh/backend/sign-in-throttle";
import { M01_LIMITS } from "@qllh/domain";
import {
  activeTeacher,
  cleanupFixtures,
  owner,
  quiesce,
  signInAs,
} from "../support/m01-fixtures";

/*
 * Giới hạn 5 phiên (thiết kế M01 mục 8.4): phiên thứ sáu bị từ chối, không tự
 * xóa phiên cũ; người dùng xác minh lại mật khẩu rồi chọn đúng một phiên của
 * mình để thu hồi. Tài khoản tạm được dọn sau khi chạy.
 */
const suffix = randomUUID().slice(0, 8);
// Mật khẩu thử, chỉ tồn tại trong lần chạy test này.
const password = `Bac-ha-${suffix}-Phien!`;
let teacher: Awaited<ReturnType<typeof activeTeacher>>;
let other: Awaited<ReturnType<typeof activeTeacher>>;

const activeSessions = (userId: string) =>
  owner.session.findMany({
    where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { lastActivityAt: "asc" },
  });

beforeAll(async () => {
  teacher = await activeTeacher(suffix, "cap", password);
  other = await activeTeacher(suffix, "khac", password);
  for (let i = 1; i <= M01_LIMITS.sessionsPerUser; i++)
    await signInAs(teacher.email, password, `Test device ${i}`);
  await signInAs(other.email, password, "Test device other");
  await quiesce(suffix);
});

afterAll(async () => {
  await cleanupFixtures(suffix);
  await owner.$disconnect();
});

describe("session cap", () => {
  it("refuses a sixth session without deleting old ones or counting a failed sign-in", async () => {
    for (let i = 0; i < M01_LIMITS.signInFailures + 1; i++)
      await expect(
        signInAs(teacher.email, password, "Test device 6"),
      ).rejects.toMatchObject({ body: { code: "SESSION_LIMIT_REACHED" } });
    expect(await activeSessions(teacher.userId)).toHaveLength(
      M01_LIMITS.sessionsPerUser,
    );
    // Mật khẩu đúng nên không bị tính là đăng nhập sai.
    expect(await checkSignInAllowed(teacher.email, "local")).toBeNull();
  });

  it("issues a challenge only for the right password and only at the limit", async () => {
    await expect(
      createSessionLimitChallenge({
        email: teacher.email,
        password: "sai-mat-khau-123",
      }),
    ).rejects.toMatchObject({ code: "INVALID_CREDENTIALS", status: 401 });
    await expect(
      createSessionLimitChallenge({ email: other.email, password }),
    ).rejects.toMatchObject({ code: "SESSION_LIMIT_NOT_REACHED" });

    const { sessions } = await createSessionLimitChallenge({
      email: teacher.email.toUpperCase(),
      password,
    });
    expect(sessions.map((s) => s.userAgent)).toEqual(
      Array.from(
        { length: M01_LIMITS.sessionsPerUser },
        (_, i) => `Test device ${i + 1}`,
      ),
    );
  });

  it("revokes only the chosen session of the same user, once", async () => {
    const { challenge, sessions } = await createSessionLimitChallenge({
      email: teacher.email,
      password,
    });
    const [otherSession] = await activeSessions(other.userId);
    await expect(
      resolveSessionLimitChallenge({ challenge, sessionId: otherSession!.id }),
    ).rejects.toMatchObject({ code: "SESSION_NOT_FOUND" });
    expect(await activeSessions(other.userId)).toHaveLength(1);

    const oldest = sessions[0]!;
    await expect(
      resolveSessionLimitChallenge({ challenge, sessionId: oldest.id }),
    ).resolves.toEqual({ revoked: true });
    await expect(
      resolveSessionLimitChallenge({ challenge, sessionId: sessions[1]!.id }),
    ).rejects.toMatchObject({ code: "TOKEN_INVALID_OR_EXPIRED" });

    await signInAs(teacher.email, password, "Test device 6");
    await quiesce(suffix);
    const remaining = await activeSessions(teacher.userId);
    expect(remaining).toHaveLength(M01_LIMITS.sessionsPerUser);
    expect(remaining.map((s) => s.id)).not.toContain(oldest.id);
    expect(remaining.map((s) => s.userAgent)).toContain("Test device 6");
  });
});
