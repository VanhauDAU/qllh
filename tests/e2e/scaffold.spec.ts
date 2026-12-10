import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test("theme persists, follows system and all three languages render", async ({
  page,
}, testInfo) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.getByRole("combobox", { name: "Giao diện" }).selectOption("light");
  await expect(page.locator("html")).not.toHaveClass(/dark/);
  await page.reload();
  await expect(page.locator("html")).not.toHaveClass(/dark/);
  await page
    .getByRole("combobox", { name: "Giao diện" })
    .selectOption("system");
  await page.emulateMedia({ colorScheme: "light" });
  await expect(page.locator("html")).not.toHaveClass(/dark/);
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.getByRole("combobox", { name: "Ngôn ngữ" }).selectOption("en");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await page.getByRole("combobox", { name: "Language" }).selectOption("zh-CN");
  await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");
  await expect(page.getByRole("heading", { name: "登录" })).toBeVisible();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: testInfo.outputPath("auth-dark-zh.png"),
    fullPage: true,
  });
});

test("one login page serves every portal in both themes", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
  for (const theme of ["light", "dark"]) {
    await page.getByRole("combobox", { name: "Giao diện" }).selectOption(theme);
    await expect(page.getByRole("button", { name: "Đăng nhập" })).toHaveCSS(
      "background-color",
      theme === "dark" ? "rgb(111, 211, 174)" : "rgb(14, 124, 94)",
    );
    await expect(
      page.getByRole("button", { name: "Tiếp tục với Google" }),
    ).toHaveCSS(
      "background-color",
      theme === "dark" ? "rgb(22, 30, 27)" : "rgb(255, 255, 255)",
    );
    const result = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    expect(result.violations).toEqual([]);
  }

  await expect(
    page.getByRole("heading", { name: "Đăng nhập", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Đăng nhập" })).toBeEnabled();
  await expect(page.getByLabel("Email")).toBeVisible();
  await expect(page.locator('input[name="password"]')).toBeVisible();
  await expect(page.getByRole("navigation")).toHaveCount(0);

  await expect(
    page.getByRole("link", { name: "Kích hoạt tài khoản" }),
  ).toHaveAttribute("href", "/giaovien/activate");

  // Mỗi tài khoản chỉ thuộc một vai trò: mọi cổng đều dùng chung /login.
  for (const portal of ["/hocvien", "/giaovien", "/admin"]) {
    await page.goto(portal);
    await expect(page).toHaveURL(/\/login$/);
  }
  expect(
    (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze())
      .violations,
  ).toEqual([]);
});

test("legacy auth links resolve inside their portal", async ({ page }) => {
  await page.goto("/activate?token=example");
  await expect(page).toHaveURL(/\/giaovien\/activate\?token=example$/);
  await page.goto("/activate-admin?token=example");
  await expect(page).toHaveURL(/\/admin\/activate\?token=example$/);
  await page.goto("/two-factor");
  await expect(page).toHaveURL(/\/admin\/two-factor$/);
  await page.goto("/account");
  await expect(page).toHaveURL(/\/login$/);
});

test("public account registration stays closed", async ({ request }) => {
  const r = await request.post("/api/auth/sign-up/email", {
    headers: { Origin: "http://localhost:3000" },
    data: {
      name: "Scaffold test",
      email: "no-onboarding@example.invalid",
      password: "NotARealAccount123!",
    },
  });
  expect(r.ok()).toBe(false);
  expect(r.status()).toBeLessThan(500);
});

test("portal APIs reject guests", async ({ request }) => {
  for (const path of ["/api/m01/admin/dashboard", "/api/m01/workspace"]) {
    const response = await request.get(path);
    expect(response.status()).toBe(401);
  }
});
