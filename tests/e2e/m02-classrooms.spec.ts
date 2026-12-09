import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { provisionTeacher } from "@qllh/services";
import {
  cleanupFixtures,
  fixtureAdmin,
  fixtureIds,
  owner,
  resetLoopbackSignInLimit,
  takeOutbox,
} from "../support/m01-fixtures";

const suffix = randomUUID().slice(0, 8);
const ids = fixtureIds(suffix);
const password = `Bac-ha-${suffix}-Lake!`;
let token = "";

test.beforeAll(async () => {
  await resetLoopbackSignInLimit();
  const adminId = await fixtureAdmin(suffix);
  await provisionTeacher(
    { id: adminId, role: "ADMIN", requestId: ids.requestId },
    {
      name: `Giáo viên ${suffix}`,
      email: ids.email("classroom-ui"),
      phoneE164: `+8491${String(Date.now()).slice(-7)}`,
      workspaceName: `Lớp UI ${suffix}`,
      workspaceSlug: `e2e-class-${suffix}`,
    },
  );
  const payload = await takeOutbox(
    suffix,
    "identity.teacher.activation.requested",
    ids.email("classroom-ui"),
  );
  token = String(payload?.token ?? "");
});
test.afterAll(async () => {
  await cleanupFixtures(suffix);
  await owner.$disconnect();
});

test("teacher creates a course and class and opens the 11-tab detail", async ({
  page,
}) => {
  await page.goto(`/giaovien/activate?token=${encodeURIComponent(token)}`);
  await page
    .getByRole("textbox", { name: "Số điện thoại" })
    .fill(`+8492${String(Date.now()).slice(-7)}`);
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole("button", { name: "Kích hoạt tài khoản" }).click();
  await expect(
    page
      .locator("[data-sonner-toast]")
      .filter({ hasText: "đã được kích hoạt" }),
  ).toBeVisible();
  await page.goto("/giaovien");
  await page
    .getByRole("textbox", { name: "Email" })
    .fill(ids.email("classroom-ui"));
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: `Lớp UI ${suffix}` }),
  ).toBeVisible();
  await page.goto("/giaovien/khoa-hoc");
  await page.getByRole("button", { name: "Tạo khóa học" }).click();
  await page
    .getByRole("textbox", { name: "Tên khóa học" })
    .fill(`Khóa E2E ${suffix}`);
  await page.getByRole("button", { name: "Lưu", exact: true }).click();
  await expect(page.getByText(`Khóa E2E ${suffix}`)).toBeVisible();
  await page.goto("/giaovien/lop-hoc");
  await page.getByRole("button", { name: "Tạo lớp học" }).click();
  await page
    .getByRole("textbox", { name: "Tên lớp" })
    .fill(`Lớp E2E ${suffix}`);
  await page.getByRole("button", { name: "Lưu", exact: true }).click();
  await expect(page.getByText(`Lớp E2E ${suffix}`)).toBeVisible();
  await page.getByRole("link", { name: "Chi tiết" }).click();
  await expect(
    page.getByRole("navigation", { name: "Lớp học" }).getByRole("link"),
  ).toHaveCount(11);
  await page
    .getByRole("navigation", { name: "Lớp học" })
    .getByRole("link", { name: "Cài đặt lớp" })
    .click();
  await expect(page).toHaveURL(/tab=cai-dat/);
  await page.getByRole("button", { name: "Kích hoạt" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Lưu" }).click();
  await expect(
    page.getByRole("button", { name: "Kết thúc lớp" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Kết thúc lớp" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Lưu" }).click();
  await expect(page.getByRole("button", { name: "Mở lại lớp" })).toBeVisible();
  await page.getByRole("button", { name: "Lưu trữ" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Lưu" }).click();
  await expect(page.getByRole("button", { name: "Khôi phục" })).toBeVisible();
});
