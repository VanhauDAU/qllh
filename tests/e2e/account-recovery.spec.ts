import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test("forgot password is reachable from login and never reveals accounts", async ({
  page,
}) => {
  await page.goto("/hocvien");
  await page.getByRole("link", { name: "Quên mật khẩu?" }).click();
  await expect(page).toHaveURL(/\/forgot-password\?portal=student$/);
  await expect(
    page.getByRole("heading", { name: "Quên mật khẩu" }),
  ).toBeVisible();
  await page
    .getByRole("textbox", { name: "Email" })
    .fill(`nobody-${Date.now()}@example.invalid`);
  await page.getByRole("button", { name: "Gửi link đặt lại" }).click();
  // Cùng một thông báo dù email có tồn tại hay không; khi gửi dồn dập
  // thì bị giới hạn tần suất (cũng không tiết lộ gì về tài khoản).
  // (thông báo giới hạn hiện bằng toast nên tìm trên toàn trang).
  await expect(
    page
      .getByText(/Nếu email có trong hệ thống|Bạn thao tác quá nhanh/)
      .first(),
  ).toBeVisible();
  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(result.violations).toEqual([]);
});

test("admin login has no self-service password reset", async ({ page }) => {
  await page.goto("/admin");
  await expect(page.getByRole("link", { name: "Quên mật khẩu?" })).toHaveCount(
    0,
  );
});

test("reset and role-change links explain an invalid token in every language", async ({
  page,
}) => {
  await page.goto("/reset-password");
  await expect(page.locator("main").getByRole("alert")).toHaveText(
    "Link không hợp lệ hoặc đã hết hạn.",
  );
  await page.getByRole("combobox", { name: "Ngôn ngữ" }).selectOption("zh-CN");
  await expect(page.locator("main").getByRole("alert")).toHaveText(
    "链接无效或已过期。",
  );
  await page.getByRole("combobox", { name: "语言" }).selectOption("vi");
  await expect(page.locator("html")).toHaveAttribute("lang", "vi");

  await page.goto("/role-change/consent?token=invalid-token");
  await expect(
    page.getByRole("heading", { name: "Xác nhận đổi vai trò" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Tôi đồng ý đổi vai trò" }).click();
  // Lỗi hiện bằng toast ở góc trên bên phải, không chèn vào form.
  const toaster = page.locator(
    '[data-sonner-toaster][data-y-position="top"][data-x-position="right"]',
  );
  await expect(toaster.locator("[data-sonner-toast]")).toHaveText(
    /Link không hợp lệ hoặc đã hết hạn\./,
  );
});
