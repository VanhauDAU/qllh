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
const windowsChrome =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";
const devices = [
  windowsChrome,
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7; rv:140.0) Gecko/20100101 Firefox/140.0",
  "Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36",
  "Classroom kiosk",
];

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  test.skip(
    test.info().project.name !== "desktop",
    "Chạy một lần trên desktop",
  );
  await resetLoopbackSignInLimit();
  teacher = await activeTeacher(suffix, "thietbi", password);
  for (const device of devices) await signInAs(teacher.email, password, device);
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
  // Tên thiết bị dễ đọc, không hiện chuỗi user-agent thô.
  for (const label of [
    "Chrome · Windows",
    "Safari · iOS/iPadOS",
    "Firefox · macOS",
    "Chrome · Android",
    "Trình duyệt khác · Hệ điều hành khác",
  ])
    await expect(rows.filter({ hasText: label })).toHaveCount(1);
  await expect(rows.filter({ hasText: "Mozilla" })).toHaveCount(0);
  await expect(rows.first()).toContainText("Hoạt động gần nhất:");
  await rows
    .filter({ hasText: "Chrome · Windows" })
    .getByRole("button", { name: "Thu hồi" })
    .click();

  await expect(
    page.getByRole("heading", { level: 1, name: "Giáo viên thietbi" }),
  ).toBeVisible();
  const sessions = await owner.session.findMany({
    where: { userId: teacher.userId, revokedAt: null },
    select: { userAgent: true },
  });
  expect(sessions).toHaveLength(M01_LIMITS.sessionsPerUser);
  expect(sessions.map((s) => s.userAgent)).not.toContain(windowsChrome);
  expect(
    await owner.auditEvent.count({
      where: { action: "session.revoked", actorId: teacher.userId },
    }),
  ).toBe(1);
});
