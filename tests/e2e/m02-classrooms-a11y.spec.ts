import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { activateClass, createClass, createCourse } from "@qllh/services";
import {
  activeTeacher,
  cleanupFixtures,
  fixtureIds,
  owner,
  resetLoopbackSignInLimit,
} from "../support/m01-fixtures";

const suffix = randomUUID().slice(0, 8);
const ids = fixtureIds(suffix);
const password = `Hoa-sen-${suffix}-Lake!`;
let courseId = "";
let classId = "";
let activeClassId = "";

const labels = {
  vi: { course: "Tạo khóa học", class: "Tạo lớp học", table: "Dạng danh sách" },
  en: { course: "Create course", class: "Create class", table: "List" },
  "zh-CN": { course: "创建课程", class: "创建班级", table: "列表" },
} as const;

async function signIn(page: Page) {
  await resetLoopbackSignInLimit();
  await page.goto("/giaovien");
  await page
    .getByRole("textbox", { name: "Email" })
    .fill(ids.email("classrooms-a11y"));
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Đăng nhập", exact: true }),
  ).toHaveCount(0, { timeout: 20_000 });
}

async function checkPage(page: Page, scenario: string) {
  // Đo màu ở trạng thái cuối của theme, tránh bắt giữa chuyển màu CSS.
  await page.addStyleTag({
    content:
      "*,*::before,*::after{transition-duration:0s!important;animation-duration:0s!important}",
  });
  await page.waitForTimeout(250);
  const audit = new AxeBuilder({ page }).withTags([
    "wcag2a",
    "wcag2aa",
    "wcag21aa",
  ]);
  // Nền của modal bị phủ scrim và không thao tác được; quét vùng dialog khi mở.
  if (await page.getByRole("dialog").count()) audit.include('[role="dialog"]');
  const result = await audit.analyze();
  const serious = result.violations.filter(
    (item) => item.impact === "serious" || item.impact === "critical",
  );
  expect(
    serious.map((item) => ({
      id: item.id,
      targets: item.nodes.map((node) => ({
        target: node.target,
        html: node.html,
        failure: node.failureSummary,
      })),
    })),
    scenario,
  ).toEqual([]);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    `${scenario}: horizontal scroll`,
  ).toBe(true);
}

async function checkTouch(target: Locator) {
  const box = await target.boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
}

test.beforeAll(async () => {
  const teacher = await activeTeacher(suffix, "classrooms-a11y", password);
  const actor = {
    id: teacher.userId,
    role: "TEACHER" as const,
    requestId: ids.requestId,
  };
  const course = await createCourse(actor, { name: `Khóa a11y ${suffix}` });
  courseId = course.id;
  classId = (
    await createClass(actor, {
      courseId,
      name: `Lớp a11y ${suffix}`,
      capacity: 5,
      mode: "ONLINE",
      baseFee: "0",
      timezone: "Asia/Ho_Chi_Minh",
    })
  ).id;
  const active = await createClass(actor, {
    courseId,
    name: `Lớp đang học ${suffix}`,
    capacity: 5,
    mode: "ONLINE",
    baseFee: "0",
    timezone: "Asia/Ho_Chi_Minh",
  });
  activeClassId = active.id;
  await activateClass(actor, active.id, { expectedVersion: active.version });
});

test.afterAll(async () => {
  await cleanupFixtures(suffix);
  await owner.$disconnect();
});

test("classroom dialogs support focus, Escape and mobile touch targets", async ({
  page,
}, info) => {
  test.setTimeout(120_000);
  if (info.project.name === "mobile")
    await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  await page.goto("/giaovien/khoa-hoc");
  const courseTrigger = page.getByRole("button", { name: labels.vi.course });
  await checkTouch(courseTrigger);
  await courseTrigger.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await checkPage(page, "course dialog");
  await checkTouch(
    page.getByRole("dialog").getByRole("button", { name: "Lưu", exact: true }),
  );
  for (let index = 0; index < 6; index++) {
    await page.keyboard.press("Tab");
    await expect
      .poll(
        () =>
          page.evaluate(() =>
            Boolean(
              document
                .querySelector('[role="dialog"]')
                ?.contains(document.activeElement) ||
              document.activeElement?.hasAttribute("data-base-ui-focus-guard"),
            ),
          ),
        { message: `Tab ${index} stays in the modal`, timeout: 1_000 },
      )
      .toBe(true);
  }
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(courseTrigger).toBeFocused();

  await page.goto("/giaovien/lop-hoc");
  const classTrigger = page.getByRole("link", { name: labels.vi.class });
  await checkTouch(classTrigger);
  await classTrigger.click();
  await expect(page).toHaveURL(/\/giaovien\/lop-hoc\/moi/);
  const wizard = page.locator("form");
  await checkPage(page, "class wizard step 1");
  await wizard.getByRole("button", { name: "Tiếp tục" }).click();
  await wizard
    .getByRole("textbox", { name: "Tên lớp" })
    .fill(`Lớp kiểm tra ${suffix}`);
  for (let step = 3; step <= 7; step++) {
    await checkTouch(wizard.getByRole("button", { name: "Tiếp tục" }));
    await wizard.getByRole("button", { name: "Tiếp tục" }).click();
    await checkPage(page, `class wizard step ${step}`);
  }
  await checkTouch(wizard.getByRole("button", { name: "Tạo và mở lớp" }));
  await checkTouch(wizard.getByRole("button", { name: "Lưu nháp" }));
});

test("course and class lifecycle dialogs close with Escape", async ({
  page,
}, info) => {
  test.setTimeout(120_000);
  if (info.project.name === "mobile")
    await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  await page.goto(`/giaovien/khoa-hoc/${courseId}`);
  await page.getByRole("button", { name: "Lưu trữ", exact: true }).click();
  await checkPage(page, "course archive dialog");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await page.goto(`/giaovien/lop-hoc/${classId}`);
  await page
    .getByRole("button", { name: `Thêm thao tác cho Lớp a11y ${suffix}` })
    .click();
  await page.getByRole("menuitem", { name: "Xóa lớp" }).click();
  await checkPage(page, "class delete dialog");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await page.goto(`/giaovien/lop-hoc/${activeClassId}`);
  await page
    .getByRole("button", { name: `Thêm thao tác cho Lớp đang học ${suffix}` })
    .click();
  await page.getByRole("menuitem", { name: "Kết thúc lớp" }).click();
  await checkPage(page, "class complete dialog");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("course and class screens meet axe and 390px layout across locales and themes", async ({
  page,
}, info) => {
  test.setTimeout(360_000);
  if (info.project.name === "mobile")
    await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const baseURL = test.info().project.use.baseURL ?? "http://localhost:3100";
  for (const locale of ["vi", "en", "zh-CN"] as const) {
    for (const theme of ["light", "dark", "system"] as const) {
      await page.context().addCookies([
        { name: "locale", value: locale, url: baseURL },
        { name: "theme", value: theme, url: baseURL },
      ]);
      await page.emulateMedia({
        colorScheme: theme === "system" ? "dark" : "light",
      });
      for (const route of [
        "/giaovien/khoa-hoc",
        `/giaovien/khoa-hoc/${courseId}`,
        "/giaovien/lop-hoc",
        `/giaovien/lop-hoc/${classId}`,
        "/giaovien/lop-hoc/moi",
      ]) {
        await page.goto(route);
        await expect(page.locator("main")).toBeVisible();
        if (route === "/giaovien/lop-hoc")
          await expect(
            page.getByRole("link", { name: labels[locale].class }),
          ).toBeVisible();
        if (route === "/giaovien/khoa-hoc")
          await expect(
            page.getByText(`Khóa a11y ${suffix}`).first(),
          ).toBeVisible();
        if (route.endsWith(courseId) && route !== "/giaovien/khoa-hoc")
          await expect(
            page.getByRole("heading", { name: `Khóa a11y ${suffix}` }).first(),
          ).toBeVisible();
        if (route.endsWith(classId))
          await expect(
            page.getByRole("heading", { name: `Lớp a11y ${suffix}` }).first(),
          ).toBeVisible();
        await checkPage(page, `${locale}/${theme}/${route}`);
      }
      for (const tab of ["tuyen-sinh", "hoc-vien", "cai-dat"]) {
        await page.goto(`/giaovien/lop-hoc/${classId}?tab=${tab}`);
        await expect(
          page.getByRole("heading", { name: `Lớp a11y ${suffix}` }).first(),
        ).toBeVisible();
        await checkPage(page, `${locale}/${theme}/class ${tab}`);
      }
      await page.goto("/giaovien/lop-hoc");
      const table = page.getByRole("radio", { name: labels[locale].table });
      await table.click();
      await checkTouch(table);
      await checkPage(page, `${locale}/${theme}/class table`);
    }
  }
});
