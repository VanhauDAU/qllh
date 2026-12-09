import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import {
  activeTeacher,
  cleanupFixtures,
  fixtureIds,
  owner,
  resetLoopbackSignInLimit,
} from "../support/m01-fixtures";

const suffix = randomUUID().slice(0, 8);
const ids = fixtureIds(suffix);
const password = `Tham-muu-${suffix}-Lake!`;

test.beforeAll(async () => {
  await activeTeacher(suffix, "admissions-overview", password);
});

test.afterAll(async () => {
  await cleanupFixtures(suffix);
  await owner.$disconnect();
});

test("teacher opens all admissions tabs with keyboard and accessible mobile layout", async ({
  page,
}, testInfo) => {
  test.setTimeout(60_000);
  if (testInfo.project.name === "mobile")
    await page.setViewportSize({ width: 390, height: 844 });
  await resetLoopbackSignInLimit();
  await page.goto("/giaovien");
  await page
    .getByRole("textbox", { name: "Email" })
    .fill(ids.email("admissions-overview"));
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Đăng nhập", exact: true }),
  ).toHaveCount(0);
  for (const [tab, title] of [
    ["overview", "Tổng quan"],
    ["applications", "Đơn đăng ký"],
    ["waitlist", "Danh sách chờ"],
    ["invitations", "Lời mời"],
    ["history", "Lịch sử xử lý"],
  ]) {
    await page.goto(`/giaovien/tuyen-sinh?tab=${tab}`);
    await expect(
      page
        .getByRole("navigation", { name: "Tuyển sinh" })
        .getByRole("link", { name: title, exact: true }),
    ).toHaveAttribute("aria-current", "page");
    const result = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa"])
      .analyze();
    expect(
      result.violations.filter((violation) =>
        ["serious", "critical"].includes(violation.impact ?? ""),
      ),
    ).toEqual([]);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
  // Link cũ: trang Lời mời đã gộp vào Tuyển sinh; tab "Chờ duyệt" thành bộ lọc.
  for (const tab of ["waitlist", "invitations"]) {
    await page.goto(`/giaovien/loi-moi?tab=${tab}`);
    await expect(page).toHaveURL(
      new RegExp(`/giaovien/tuyen-sinh\\?tab=${tab}`),
    );
  }
  await page.goto("/giaovien/tuyen-sinh?tab=pending");
  await expect(
    page
      .getByRole("navigation", { name: "Lọc theo trạng thái" })
      .getByRole("link", { name: /Chờ duyệt/ }),
  ).toHaveAttribute("aria-current", "page");
  await page.goto("/giaovien/tuyen-sinh?tab=overview");
  await page.getByLabel("Từ ngày").fill("2026-12-01");
  await page.getByRole("button", { name: "Lọc", exact: true }).click();
  await expect(page).toHaveURL(/tab=overview/);
});
