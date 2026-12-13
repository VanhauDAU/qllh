import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import {
  activeTeacher,
  cleanupFixtures,
  fixtureIds,
  owner,
  resetLoopbackSignInLimit,
} from "../support/m01-fixtures";
import { lessonHref } from "../../frontend/src/features/teaching/links";
import { m03Class, m03Lesson } from "../support/m03-fixtures";
import { m04Document, m04Root } from "../support/m04-fixtures";

/*
 * E2E phần còn lại của kho tài liệu (M04): "Tài liệu buổi" ngay trong chi tiết
 * buổi của Lịch dạy (thêm từ kho → xác nhận chia sẻ cho lớp → gỡ khỏi buổi)
 * và "Chia sẻ cả thư mục" từ cây thư mục. Kiểm a11y, tràn ngang 390 px,
 * Việt/Trung và Sáng/Tối; ảnh ở tests/e2e/screenshots/m04-lesson-documents.
 */
const suffix = randomUUID().slice(0, 8);
const ids = fixtureIds(suffix);
const password = `Taileubuoi-${suffix}-A!`;
const timezone = "Asia/Ho_Chi_Minh";
test.use({ timezoneId: timezone });

const screenshotRoot = "tests/e2e/screenshots/m04-lesson-documents";
let teacher: { userId: string; workspaceId: string };
let lessonId = "";
let lessonDate = "";
let docName = "";
let folderName = "";
let className = "";

async function signIn(page: Page) {
  await resetLoopbackSignInLimit();
  await page.goto("/giaovien");
  await page.getByRole("textbox", { name: "Email" }).fill(ids.email("lesson"));
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Đăng nhập", exact: true }),
  ).toHaveCount(0, { timeout: 30_000 });
}

async function audit(page: Page) {
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
        .map((a) => a.finished.catch(() => undefined)),
    ),
  );
  const report = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(
    report.violations
      .filter((v) => v.impact === "serious" || v.impact === "critical")
      .map((v) => ({
        id: v.id,
        targets: v.nodes.map((n) => [n.target, n.failureSummary]),
      })),
  ).toEqual([]);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true);
}

test.beforeAll(async () => {
  teacher = await activeTeacher(suffix, "lesson", password);
  const klass = await m03Class(owner, {
    workspaceId: teacher.workspaceId,
    teacherId: teacher.userId,
    tag: suffix,
  });
  className = klass.name;
  // Lịch đọc khoảng tuần theo múi giờ của trình duyệt.
  const startsAt = new Date(Date.now() + 60 * 60_000);
  startsAt.setUTCSeconds(0, 0);
  const lesson = await m03Lesson(owner, {
    workspaceId: teacher.workspaceId,
    classId: klass.id,
    teacherId: teacher.userId,
    startsAt,
    timezone,
  });
  // Fixture ghi ngày địa phương cố định; Lịch dạy xếp buổi theo ngày này.
  const local = (date: Date) =>
    new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .format(date)
      .split(", ");
  const [localDate, startLocal] = local(startsAt);
  await owner.lesson.update({
    where: { id: lesson.id },
    data: {
      localOrigin: {
        localDate,
        startLocal,
        endLocal: local(lesson.endsAt)[1],
      },
    },
  });
  lessonId = lesson.id;
  lessonDate = localDate!;
  const base = { workspaceId: teacher.workspaceId, teacherId: teacher.userId };
  const root = await m04Root(owner, teacher.workspaceId, teacher.userId);
  docName = `Phiếu bài tập buổi 1 ${suffix}`;
  await m04Document(owner, { ...base, name: docName });
  folderName = `Bài nghe ${suffix}`;
  const folder = await owner.folder.create({
    data: {
      workspaceId: teacher.workspaceId,
      parentId: root.id,
      name: folderName,
      normalizedName: folderName.toLowerCase(),
      depth: 1,
      createdById: teacher.userId,
    },
  });
  await m04Document(owner, {
    ...base,
    folderId: folder.id,
    name: `Nghe chương 1 ${suffix}`,
    group: "AUDIO",
  });
});

test.afterAll(async () => {
  await cleanupFixtures(suffix);
  await owner.$disconnect();
});

async function openLesson(
  page: Page,
  heading = "Tài liệu buổi",
  tab = "Tài liệu",
) {
  await page.goto(`/giaovien/lich-day?date=${lessonDate}`);
  const card = page
    .locator(`a[href="${lessonHref(lessonId)}"]`)
    .filter({ visible: true })
    .first();
  await expect(card).toBeVisible({ timeout: 20_000 });
  await card.click();
  await expect(page).toHaveURL(new RegExp(`${lessonHref(lessonId)}$`));
  // Tiêu đề tab về sau nội dung khi chuyển trang phía trình duyệt.
  await expect(page).toHaveTitle(/.+/);
  const materials = page.locator("#teach-materials");
  await expect(materials).toBeAttached();
  const switcher = page
    .getByRole("button", { name: tab, exact: true })
    .filter({ visible: true });
  if (await switcher.isVisible()) await switcher.click();
  await expect(materials.getByRole("heading", { name: heading })).toBeVisible();
  return materials;
}

test("giáo viên gắn tài liệu vào buổi ngay trên Lịch dạy và chia sẻ cả thư mục", async ({
  page,
}, info) => {
  test.setTimeout(240_000);
  const mobile = info.project.name === "mobile";
  if (mobile) await page.setViewportSize({ width: 390, height: 844 });
  const baseURL = info.project.use.baseURL ?? "http://localhost:3000";

  await signIn(page);
  let materials = await openLesson(page);
  await expect(
    materials.getByText("Buổi này chưa có tài liệu.", { exact: true }),
  ).toBeVisible();
  await audit(page);
  await page.screenshot({
    path: `${screenshotRoot}/${info.project.name}-vi-light-empty.png`,
  });

  // Thêm từ kho → tài liệu chưa chia sẻ cho lớp → hỏi xác nhận.
  await materials.getByRole("button", { name: "Thêm tài liệu" }).click();
  await page.getByRole("menuitem", { name: "Chọn từ kho tài liệu" }).click();
  const picker = page.getByRole("dialog").filter({ hasText: docName });
  await expect(picker).toBeVisible({ timeout: 15_000 });
  await picker.getByRole("button", { name: new RegExp(docName) }).click();
  await picker.getByRole("button", { name: "Chọn 1 tài liệu" }).click();
  const confirm = page
    .getByRole("dialog")
    .filter({ hasText: "Chia sẻ 1 tài liệu cho lớp?" });
  await expect(confirm.getByText(`• ${docName}`)).toBeVisible();
  await audit(page);
  await page.screenshot({
    path: `${screenshotRoot}/${info.project.name}-vi-light-confirm.png`,
  });
  await confirm
    .getByRole("button", { name: "Chia sẻ và gắn vào buổi" })
    .click();
  await expect(
    page.getByText("Đã gắn và chia sẻ tài liệu cho lớp"),
  ).toBeVisible();

  await expect(materials.getByRole("link", { name: docName })).toBeVisible({
    timeout: 15_000,
  });
  await expect(materials.getByText("Đang chia sẻ")).toBeVisible();
  await audit(page);
  await page.screenshot({
    path: `${screenshotRoot}/${info.project.name}-vi-light-attached.png`,
  });

  // Việt/Trung, Sáng/Tối.
  await page.context().addCookies([
    { name: "locale", value: "zh-CN", url: baseURL },
    { name: "theme", value: "dark", url: baseURL },
  ]);
  await page.emulateMedia({ colorScheme: "dark" });
  materials = await openLesson(page, "课次资料", "资料");
  await expect(materials.getByRole("link", { name: docName })).toBeVisible();
  await audit(page);
  await page.screenshot({
    path: `${screenshotRoot}/${info.project.name}-zh-dark-attached.png`,
  });
  await page.context().addCookies([
    { name: "locale", value: "vi", url: baseURL },
    { name: "theme", value: "light", url: baseURL },
  ]);
  await page.emulateMedia({ colorScheme: "light" });

  // Gỡ khỏi buổi: hộp thoại nói rõ không thu hồi chia sẻ.
  materials = await openLesson(page);
  await materials
    .getByRole("button", { name: `Gỡ ${docName} khỏi buổi` })
    .click();
  const remove = page
    .getByRole("dialog")
    .filter({ hasText: "Lớp vẫn xem được trong tab Tài liệu" });
  await audit(page);
  await page.screenshot({
    path: `${screenshotRoot}/${info.project.name}-vi-light-remove.png`,
  });
  await remove.getByRole("button", { name: "Gỡ khỏi buổi" }).click();
  await expect(page.getByText("Đã gỡ tài liệu khỏi buổi")).toBeVisible();

  // Chia sẻ cả thư mục từ cây (mobile: cây nằm trong sheet).
  await page.goto("/giaovien/tai-lieu");
  if (mobile)
    await page
      .getByRole("main")
      .getByRole("button", { name: "Thư mục", exact: true })
      .click();
  await page
    .getByRole("button", { name: `Thao tác với thư mục ${folderName}` })
    .filter({ visible: true })
    .first()
    .click();
  await page.getByRole("menuitem", { name: "Chia sẻ cả thư mục" }).click();
  const share = page
    .getByRole("dialog")
    .filter({ hasText: `Chia sẻ thư mục “${folderName}”` });
  await expect(
    share.getByText(/tài liệu thêm sau không tự chia sẻ/),
  ).toBeVisible();
  await share.getByRole("checkbox", { name: new RegExp(className) }).check();
  await audit(page);
  await page.screenshot({
    path: `${screenshotRoot}/${info.project.name}-vi-light-share-folder.png`,
  });
  await share.getByRole("button", { name: "Chia sẻ", exact: true }).click();
  await expect(page.getByText(/Đã tạo \d+ chia sẻ/)).toBeVisible();
});
