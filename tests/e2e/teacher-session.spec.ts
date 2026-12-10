import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { emailTokenFromOutbox, provisionTeacher } from "@qllh/services";
import {
  cleanupFixtures,
  fixtureAdmin,
  fixtureIds,
  owner,
  resetLoopbackSignInLimit,
  takeOutbox,
} from "../support/m01-fixtures";

/*
 * AT-001/002 trên trình duyệt: Admin mời → giáo viên kích hoạt bằng link email
 * → đăng nhập → dùng cổng → đăng xuất. Tài khoản tạm được xóa sau khi chạy.
 */
const suffix = randomUUID().slice(0, 8);
const ids = fixtureIds(suffix);
const workspaceName = `Lớp E2E ${suffix}`;
// Mật khẩu thử, chỉ tồn tại trong lần chạy test này.
const password = `Bac-ha-${suffix}-Lake!`;
let token = "";
let workspaceId = "";

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  test.skip(
    test.info().project.name !== "desktop",
    "Chạy một lần trên desktop",
  );
  await resetLoopbackSignInLimit();
  const adminId = await fixtureAdmin(suffix);
  const created = await provisionTeacher(
    { id: adminId, role: "ADMIN", requestId: ids.requestId },
    {
      name: "Giáo viên E2E",
      email: ids.email("teacher"),
      phoneE164: `+8491${String(Date.now()).slice(-7)}`,
      workspaceName,
      workspaceSlug: `e2e-${suffix}`,
    },
  );
  workspaceId = created.workspaceId;
  const payload = await takeOutbox(
    suffix,
    "identity.teacher.activation.requested",
    ids.email("teacher"),
  );
  token = String(
    emailTokenFromOutbox("identity.teacher.activation.requested", payload) ??
      "",
  );
});

test.afterAll(async () => {
  await cleanupFixtures(suffix);
  await owner.$disconnect();
});

test("an invited teacher activates, signs in, themes the workspace and signs out", async ({
  page,
}) => {
  const toasts = page.locator(
    '[data-sonner-toaster][data-y-position="top"][data-x-position="right"] [data-sonner-toast]',
  );

  await page.goto(`/giaovien/activate?token=${encodeURIComponent(token)}`);
  await page
    .getByRole("textbox", { name: "Số điện thoại" })
    .fill(`+8492${String(Date.now()).slice(-7)}`);
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole("button", { name: "Kích hoạt tài khoản" }).click();
  await expect(toasts.filter({ hasText: "đã được kích hoạt" })).toBeVisible();

  await page.goto("/giaovien");
  await page.getByRole("textbox", { name: "Email" }).fill(ids.email("teacher"));
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Giáo viên E2E" }),
  ).toBeVisible();

  await page.goto("/giaovien/workspace?tab=appearance");
  await page.getByRole("radio", { name: "Đại dương" }).click();
  await page.getByRole("button", { name: "Lưu màu" }).click();
  await expect(
    toasts.filter({ hasText: "Đã lưu màu giao diện." }),
  ).toBeVisible();
  const profile = await owner.workspaceProfile.findUnique({
    where: { workspaceId },
    select: { brandColor: true },
  });
  expect(profile?.brandColor).toMatch(/^#[0-9a-f]{6}$/);

  await page.getByRole("button", { name: "Mở menu tài khoản" }).click();
  await page.getByRole("menuitem", { name: "Đăng xuất" }).click();
  await expect(
    page.getByRole("heading", { name: "Đăng nhập giáo viên" }),
  ).toBeVisible();
  await page.goto("/giaovien/account");
  await expect(
    page.getByRole("heading", { name: "Đăng nhập giáo viên" }),
  ).toBeVisible();
});

test("an activation link works only once", async ({ page }) => {
  await page.goto(`/giaovien/activate?token=${encodeURIComponent(token)}`);
  await page
    .getByRole("textbox", { name: "Số điện thoại" })
    .fill(`+8493${String(Date.now()).slice(-7)}`);
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole("button", { name: "Kích hoạt tài khoản" }).click();
  await expect(
    page.locator("[data-sonner-toast]").filter({
      hasText: "Link không hợp lệ hoặc đã hết hạn.",
    }),
  ).toBeVisible();
});
