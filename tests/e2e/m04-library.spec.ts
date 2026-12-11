import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { activateStudent } from "@qllh/backend/m02";
import { hashToken, issueClassInvitations, m02TokenLink } from "@qllh/services";
import {
  activeTeacher,
  cleanupFixtures,
  fixtureIds,
  owner,
  resetLoopbackSignInLimit,
} from "../support/m01-fixtures";
import { m03Class } from "../support/m03-fixtures";
import { m04Document, m04Root, m04Share } from "../support/m04-fixtures";

/*
 * E2E kho tài liệu (M04): giáo viên xem kho, tạo thư mục, thêm liên kết, tải
 * tệp lên (dòng hiện ngay ở trạng thái kiểm tra), mở chi tiết và chia sẻ cho
 * lớp qua hộp thoại có dòng hậu quả; học viên thấy đúng tài liệu được chia sẻ.
 * Kiểm a11y, tràn ngang 390 px, Việt/Trung và Sáng/Tối; ảnh ở
 * tests/e2e/screenshots/m04-library.
 */
const suffix = randomUUID().slice(0, 8);
const ids = fixtureIds(suffix);
const teacherPassword = `Khotailieu-${suffix}-A!`;
const studentPassword = `Hocvien-${suffix}-B!`;
const studentEmail = ids.email("library-student");
const TZ = "Asia/Ho_Chi_Minh";
const screenshotRoot = "tests/e2e/screenshots/m04-library";
let teacher: { userId: string; workspaceId: string };
let classId = "";
let sharedName = "";
let unsharedId = "";

async function signIn(page: Page, portal: string, email: string, pw: string) {
  await resetLoopbackSignInLimit();
  await page.goto(portal);
  await page.getByRole("textbox", { name: "Email" }).fill(email);
  await page.locator('input[name="password"]').fill(pw);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Đăng nhập", exact: true }),
  ).toHaveCount(0, { timeout: 30_000 });
}

async function audit(page: Page) {
  // Đợi hiệu ứng chuyển (mở hộp thoại, nút hết mờ) xong rồi mới đo tương phản.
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
  teacher = await activeTeacher(suffix, "library-ui", teacherPassword);
  const klass = await m03Class(owner, {
    workspaceId: teacher.workspaceId,
    teacherId: teacher.userId,
    tag: suffix,
  });
  classId = klass.id;
  const issued = await issueClassInvitations(
    { id: teacher.userId, role: "TEACHER", requestId: ids.requestId },
    classId,
    { recipients: [{ email: studentEmail, name: "Học viên kho tài liệu" }] },
  );
  expect(issued.results[0]?.outcome).toBe("ISSUED");
  const invitation = await owner.invitation.findFirstOrThrow({
    where: { workspaceId: teacher.workspaceId, emailNormalized: studentEmail },
  });
  const url = m02TokenLink(
    "m02.invitation.issued",
    invitation.id,
    invitation.tokenVersion,
  )!;
  const token = new URL(url).searchParams.get("token")!;
  await owner.invitation.update({
    where: { id: invitation.id },
    data: {
      tokenHash: hashToken(token),
      lastSentAt: new Date(),
      deliveryStatus: "SENT",
    },
  });
  const activated = await activateStudent(
    {
      token,
      name: "Học viên kho tài liệu",
      phoneE164: `+847${Date.now().toString().slice(-8)}`,
      password: studentPassword,
      locale: "vi",
      timezone: TZ,
    },
    new Headers(),
  );
  expect(activated.enrolled).toBe(true);

  // Kho có sẵn vài tài liệu (hàng database, không có byte trên kho).
  const base = { workspaceId: teacher.workspaceId, teacherId: teacher.userId };
  await m04Root(owner, teacher.workspaceId, teacher.userId);
  sharedName = `Giáo trình HSK 1 ${suffix}`;
  const shared = await m04Document(owner, { ...base, name: sharedName });
  await m04Share(owner, {
    ...base,
    versionId: shared.version.id,
    classId,
  });
  const unshared = await m04Document(owner, {
    ...base,
    name: `Từ vựng chương 2 ${suffix}`,
    group: "WORD",
  });
  unsharedId = unshared.document.id;
  await m04Document(owner, {
    ...base,
    name: `Bài nghe 3 ${suffix}`,
    group: "AUDIO",
  });
});

test.afterAll(async () => {
  await cleanupFixtures(suffix);
  await owner.$disconnect();
});

test("mở thư mục từ Tất cả tài liệu", async ({ page }, info) => {
  if (info.project.name === "mobile")
    await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, "/giaovien", ids.email("library-ui"), teacherPassword);
  await page.goto("/giaovien/tai-lieu");
  const name = `Thư mục mở ${suffix}`;
  await page
    .getByRole("main")
    .getByRole("button", { name: "Mới", exact: true })
    .click();
  await page.getByRole("menuitem", { name: "Thư mục mới" }).click();
  await page.getByLabel("Tên thư mục").fill(name);
  await page.getByRole("button", { name: "Tạo thư mục" }).click();
  const tile = page.getByRole("main").getByRole("link", { name }).last();
  await expect(tile).toBeVisible();
  await tile.click();
  await expect(page).toHaveURL(/\/giaovien\/tai-lieu\?folder=/);
  await expect(
    page.getByRole("heading", { name: "Kho tài liệu" }),
  ).toBeVisible();
  await expect(
    page.getByRole("navigation", { name: "Vị trí" }).getByText(name),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("navigation", { name: "Vị trí" }).getByText(name),
  ).toBeVisible();
  await audit(page);
  await page.screenshot({
    path: `${screenshotRoot}/${info.project.name}-vi-light-folder.png`,
    fullPage: true,
  });
});

test("giáo viên quản lý kho và chia sẻ cho lớp, học viên thấy tài liệu", async ({
  page,
  browser,
}, info) => {
  test.setTimeout(240_000);
  const mobile = info.project.name === "mobile";
  if (mobile) await page.setViewportSize({ width: 390, height: 844 });
  const baseURL = info.project.use.baseURL ?? "http://localhost:3000";
  const tag = `${info.project.name}-${suffix}`;

  await signIn(page, "/giaovien", ids.email("library-ui"), teacherPassword);
  await page.goto("/giaovien/tai-lieu");
  await expect(
    page.getByRole("heading", { name: "Kho tài liệu", level: 1 }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: sharedName })).toBeVisible();

  // Thư mục mới (menu "Mới").
  await page
    .getByRole("main")
    .getByRole("button", { name: "Mới", exact: true })
    .click();
  await page.getByRole("menuitem", { name: "Thư mục mới" }).click();
  await page.getByLabel("Tên thư mục").fill(`Thư mục ${tag}`);
  await page.getByRole("button", { name: "Tạo thư mục" }).click();
  await expect(page.getByText("Đã tạo thư mục")).toBeVisible();

  // Liên kết ngoài.
  await page
    .getByRole("main")
    .getByRole("button", { name: "Mới", exact: true })
    .click();
  await page.getByRole("menuitem", { name: "Thêm liên kết" }).click();
  await page
    .getByLabel("Địa chỉ liên kết")
    .fill("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
  await page.getByLabel("Tên hiển thị (không bắt buộc)").fill(`Video ${tag}`);
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Thêm liên kết" })
    .click();
  await expect(page.getByRole("link", { name: `Video ${tag}` })).toBeVisible({
    timeout: 15_000,
  });

  // Tải tệp lên: dòng tài liệu hiện ngay khi bắt đầu tải.
  const chooser = page.waitForEvent("filechooser");
  await page
    .getByRole("main")
    .getByRole("button", { name: "Mới", exact: true })
    .click();
  await page.getByRole("menuitem", { name: "Tải tệp lên" }).click();
  await (
    await chooser
  ).setFiles({
    name: `ghi-chu-${tag}.txt`,
    mimeType: "text/plain",
    buffer: Buffer.from("Bài 1: chào hỏi\n你好\n"),
  });
  await expect(page.getByRole("link", { name: `ghi-chu-${tag}` })).toBeVisible({
    timeout: 20_000,
  });

  await page.goto("/giaovien/tai-lieu");
  await audit(page);
  await page.screenshot({
    path: `${screenshotRoot}/${info.project.name}-vi-light-library.png`,
    fullPage: true,
  });

  // Chi tiết tài liệu chưa chia sẻ → "Chia sẻ cho lớp" (một nút chính).
  await page.goto(`/giaovien/tai-lieu/${unsharedId}`);
  await expect(
    page
      .getByText("Chưa chia sẻ cho lớp nào — học viên chưa thấy tài liệu này.")
      .filter({ visible: true })
      .first(),
  ).toBeVisible();
  await audit(page);
  await page.screenshot({
    path: `${screenshotRoot}/${info.project.name}-vi-light-detail.png`,
    fullPage: true,
  });
  await page
    .getByRole("button", { name: "Chia sẻ cho lớp" })
    .filter({ visible: true })
    .first()
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("checkbox", { name: /Lớp/ }).first().check();
  await expect(dialog.getByText(/học viên của 1 lớp sẽ thấy/)).toBeVisible();
  await audit(page);
  await page.screenshot({
    path: `${screenshotRoot}/${info.project.name}-vi-light-share.png`,
  });
  await dialog.getByRole("button", { name: "Chia sẻ", exact: true }).click();
  await expect(page.getByText("Đã tạo 1 chia sẻ")).toBeVisible();
  await page.goto(`/giaovien/tai-lieu/${unsharedId}?tab=chia-se`);
  await expect(page.getByText("Đang chia sẻ").first()).toBeVisible({
    timeout: 15_000,
  });

  // Tab Tài liệu của lớp, Việt/Trung và Sáng/Tối.
  for (const [locale, theme] of [
    ["vi", "light"],
    ["zh-CN", "dark"],
  ] as const) {
    await page.context().addCookies([
      { name: "locale", value: locale, url: baseURL },
      { name: "theme", value: theme, url: baseURL },
    ]);
    await page.emulateMedia({ colorScheme: theme });
    await page.goto("/giaovien/tai-lieu");
    await expect(page.getByRole("link", { name: sharedName })).toBeVisible();
    await audit(page);
    if (locale !== "vi")
      await page.screenshot({
        path: `${screenshotRoot}/${info.project.name}-${locale}-${theme}-library.png`,
        fullPage: true,
      });
    await page.goto(`/giaovien/lop-hoc/${classId}?tab=chuong-trinh`);
    await expect(page.getByRole("link", { name: sharedName })).toBeVisible();
    await audit(page);
    await page.screenshot({
      path: `${screenshotRoot}/${info.project.name}-${locale}-${theme}-class.png`,
      fullPage: true,
    });
  }

  // Học viên: chỉ thấy tài liệu được chia sẻ.
  const context = await browser.newContext({
    ...(mobile ? { viewport: { width: 390, height: 844 } } : {}),
  });
  const student = await context.newPage();
  await signIn(student, "/hocvien", studentEmail, studentPassword);
  for (const [locale, theme] of [
    ["vi", "light"],
    ["zh-CN", "dark"],
  ] as const) {
    await context.addCookies([
      { name: "locale", value: locale, url: baseURL },
      { name: "theme", value: theme, url: baseURL },
    ]);
    await student.emulateMedia({ colorScheme: theme });
    await student.goto("/hocvien/tai-lieu");
    await expect(student.getByText(sharedName)).toBeVisible();
    await expect(student.getByText(`Bài nghe 3 ${suffix}`)).toHaveCount(0);
    await audit(student);
    await student.screenshot({
      path: `${screenshotRoot}/${info.project.name}-${locale}-${theme}-student.png`,
      fullPage: true,
    });
  }
  const body = await (
    await student.request.get("/api/m04/me/documents")
  ).text();
  expect(body).toContain(sharedName);
  expect(body).not.toContain("folderId");
  expect(body).not.toContain("privateNote");
  await context.close();
});
