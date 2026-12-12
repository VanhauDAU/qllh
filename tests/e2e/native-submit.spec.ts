import { expect, test, type Page } from "@playwright/test";

/*
 * Bấm gửi khi JavaScript bị chặn hoặc chưa tải xong: trình duyệt tự gửi biểu
 * mẫu, nhưng mật khẩu không bao giờ được nằm trên URL.
 */
// Giá trị thử, không thuộc tài khoản nào.
const email = "native-submit@example.invalid";
const password = "Khong-co-that-123!";

/** Ghi mọi URL trình duyệt gọi tới để soi cả yêu cầu bị chuyển hướng. */
function watchUrls(page: Page) {
  const urls: string[] = [];
  page.on("request", (request) => urls.push(request.url()));
  return () => {
    for (const url of [...urls, page.url()]) {
      const query = new URL(url).searchParams;
      expect([...query.keys()], url).not.toContain("password");
      expect([...query.values()], url).not.toContain(password);
      expect([...query.values()], url).not.toContain(email);
    }
  };
}

async function fillLogin(page: Page) {
  await page.locator('input[name="email"]').fill(email);
  await page.locator('input[name="password"]').fill(password);
}

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("login never puts the password in the URL", async ({ page }) => {
    const expectCleanUrls = watchUrls(page);
    await page.goto("/login");
    await fillLogin(page);
    const submit = page.locator("button.login-submit");
    // Nút khóa tới khi hydrate xong nhưng không mờ đi (không nhấp nháy).
    await expect(submit).toBeDisabled();
    await expect(submit).toHaveCSS("opacity", "1");
    await submit.click({ force: true });
    await page.locator('input[name="password"]').press("Enter");
    await expect(page.locator('input[name="email"]')).toHaveValue(email);

    // Kể cả khi nút không bị khóa, trình duyệt gửi POST và trang vẫn bình thường.
    await submit.evaluate((button) => button.removeAttribute("disabled"));
    const [response] = await Promise.all([
      page.waitForResponse((item) => item.request().method() === "POST"),
      submit.click(),
    ]);
    expect(response.status()).toBe(200);
    await expect(page.locator('input[name="email"]')).toHaveValue("");
    await expect(page.locator("button.login-submit")).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);
    expectCleanUrls();
  });
});

test("login clicked while JavaScript is still loading keeps the typed values", async ({
  page,
}) => {
  const expectCleanUrls = watchUrls(page);
  let release = () => {};
  const loaded = new Promise<void>((resolve) => (release = resolve));
  await page.route(/\/_next\/static\/.*\.js/, async (route) => {
    await loaded;
    await route.continue();
  });
  await page.goto("/login", { waitUntil: "commit" });
  await fillLogin(page);
  const submit = page.locator("button.login-submit");
  await expect(submit).toBeDisabled();
  await submit.click({ force: true });
  await page.locator('input[name="password"]').press("Enter");
  expectCleanUrls();

  release();
  await expect(submit).toBeEnabled();
  await expect(page.locator('input[name="email"]')).toHaveValue(email);
  await expect(page.locator('input[name="password"]')).toHaveValue(password);
  await expect(page).toHaveURL(/\/login$/);
  expectCleanUrls();
});

test("pages with sensitive forms accept a native POST", async ({ request }) => {
  for (const path of [
    "/login",
    "/forgot-password",
    "/reset-password?token=example",
    "/giaovien/activate?token=example",
    "/admin/activate?token=example",
    "/admin/two-factor",
    "/loi-moi?token=example",
    "/don-dang-ky",
  ]) {
    const response = await request.post(path, { form: { email: "x" } });
    expect(response.status(), path).toBe(200);
    expect(response.headers()["content-type"], path).toContain("text/html");
  }
});
