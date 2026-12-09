import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

/**
 * Tắt transition/animation trước khi toast xuất hiện: nếu không, axe có thể
 * chạy lúc toast còn mờ dần và bỏ qua nó, làm kết quả đạt/trượt tùy thời điểm.
 */
async function freezeMotion(page: Page) {
  await page.addStyleTag({
    content:
      "*,*::before,*::after{transition-duration:0s!important;animation-duration:0s!important}",
  });
}

async function violations(page: Page) {
  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  return result.violations;
}

test("forgot password is reachable from login and never reveals accounts", async ({
  page,
}) => {
  await page.goto("/hocvien");
  await page.getByRole("link", { name: "Quên mật khẩu?" }).click();
  await expect(page).toHaveURL(/\/forgot-password\?portal=student$/);
  await freezeMotion(page);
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
  // Khi bị giới hạn, chờ toast hiện hẳn để axe đo đúng màu của nó.
  const toasts = page.locator("[data-sonner-toast]");
  if (await toasts.count())
    await expect(toasts.first()).toHaveAttribute("data-mounted", "true");
  expect(await violations(page)).toEqual([]);
});

test("rate-limited reset shows a readable error toast in light and dark", async ({
  page,
}) => {
  await page.goto("/forgot-password?portal=student");
  // Làm cạn giới hạn tần suất bằng request trực tiếp để giao diện chắc chắn
  // hiện toast lỗi (richColors) sau một lần bấm.
  for (let index = 0; index < 8; index += 1)
    await page.request.post("/api/auth/request-password-reset", {
      data: {
        email: `limit-${Date.now()}-${index}@example.invalid`,
        redirectTo: "/reset-password",
      },
    });
  for (const theme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: theme });
    await page.goto("/forgot-password?portal=student");
    await freezeMotion(page);
    await page
      .getByRole("textbox", { name: "Email" })
      .fill(`nobody-${theme}-${Date.now()}@example.invalid`);
    await page.getByRole("button", { name: "Gửi link đặt lại" }).click();
    const toast = page.locator('[data-sonner-toast][data-type="error"]');
    await expect(toast).toContainText("Bạn thao tác quá nhanh");
    await expect(toast).toHaveAttribute("data-mounted", "true");
    expect(await violations(page), theme).toEqual([]);
  }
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
