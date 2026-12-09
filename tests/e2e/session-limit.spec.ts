import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { M01_LIMITS } from "@qllh/domain";
import {
  activeTeacher,
  cleanupFixtures,
  owner,
  quiesce,
  resetLoopbackSignInLimit,
  signInAs,
} from "../support/m01-fixtures";

/*
 * Giới hạn 5 phiên trên trình duyệt: đã có 5 thiết bị đăng nhập thì màn đăng
 * nhập liệt kê thiết bị, người dùng chọn một phiên để thu hồi rồi vào cổng.
 * Tài khoản tạm được xóa sau khi chạy.
 */
const suffix = randomUUID().slice(0, 8);
// Mật khẩu thử, chỉ tồn tại trong lần chạy test này.
const password = `Bac-ha-${suffix}-May!`;
let teacher: Awaited<ReturnType<typeof activeTeacher>>;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  test.skip(
    test.info().project.name !== "desktop",
    "Chạy một lần trên desktop",
  );
  await resetLoopbackSignInLimit();
  teacher = await activeTeacher(suffix, "thietbi", password);
  for (let i = 1; i <= M01_LIMITS.sessionsPerUser; i++)
    await signInAs(teacher.email, password, `Classroom PC ${i}`);
  await quiesce(suffix);
});

test.afterAll(async () => {
  await cleanupFixtures(suffix);
  await owner.$disconnect();
});

test("a sixth device must revoke one session before signing in", async ({
  page,
}) => {
  await page.goto("/giaovien");
  await page.getByRole("textbox", { name: "Email" }).fill(teacher.email);
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();

  await expect(page.getByText("Đã đạt giới hạn 5 thiết bị.")).toBeVisible();
  const rows = page.locator(".device-row");
  await expect(rows).toHaveCount(M01_LIMITS.sessionsPerUser);
  await rows
    .filter({ hasText: "Classroom PC 1" })
    .getByRole("button", { name: "Thu hồi" })
    .click();

  await expect(
    page.getByRole("heading", { name: `Lớp thietbi ${suffix}` }),
  ).toBeVisible();
  const sessions = await owner.session.findMany({
    where: { userId: teacher.userId, revokedAt: null },
    select: { userAgent: true },
  });
  expect(sessions).toHaveLength(M01_LIMITS.sessionsPerUser);
  expect(sessions.map((s) => s.userAgent)).not.toContain("Classroom PC 1");
});
