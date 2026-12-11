import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { createAbsenceOnBehalf } from "@qllh/services";
import {
  activeTeacher,
  cleanupFixtures,
  fixtureIds,
  owner,
  resetLoopbackSignInLimit,
} from "../support/m01-fixtures";
import {
  m03Class,
  m03Lesson,
  m03Membership,
  m03Student,
} from "../support/m03-fixtures";
const suffix = randomUUID().slice(0, 8);
const ids = fixtureIds(suffix);
const password = `Diem-danh-${suffix}-Moon!`;
let classId = "";
let lessonId = "";
let studentId = "";
let teacher: { userId: string; workspaceId: string };
const screenshotRoot = "tests/e2e/screenshots/m03-attendance";
async function signIn(page: Page) {
  await resetLoopbackSignInLimit();
  await page.goto("/giaovien");
  await page
    .getByRole("textbox", { name: "Email" })
    .fill(ids.email("attendance-ui"));
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Đăng nhập", exact: true }),
  ).toHaveCount(0);
}
async function audit(page: Page) {
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter(
          (animation) =>
            animation.effect?.getComputedTiming().iterations !== Infinity,
        )
        .map((animation) => animation.finished.catch(() => undefined)),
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
        nodes: v.nodes.map((n) => ({
          target: n.target,
          html: n.html,
          reason: n.failureSummary,
        })),
      })),
  ).toEqual([]);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true);
}
test.beforeAll(async () => {
  teacher = await activeTeacher(suffix, "attendance-ui", password);
  const klass = await m03Class(owner, {
    workspaceId: teacher.workspaceId,
    teacherId: teacher.userId,
    tag: suffix,
  });
  classId = klass.id;
  const person = await m03Student(owner, {
    workspaceId: teacher.workspaceId,
    suffix,
    name: "attendance-ui",
    code: `HV${suffix}`,
  });
  studentId = person.student.id;
  const member = await m03Membership(owner, {
    workspaceId: teacher.workspaceId,
    classId,
    studentId,
    joinedAt: new Date("2026-01-01T00:00:00Z"),
  });
  const past = await m03Lesson(owner, {
    workspaceId: teacher.workspaceId,
    classId,
    teacherId: teacher.userId,
    startsAt: new Date(Date.now() - 3_600_000),
  });
  lessonId = past.id;
  const future = await m03Lesson(owner, {
    workspaceId: teacher.workspaceId,
    classId,
    teacherId: teacher.userId,
    startsAt: new Date(Date.now() + 7 * 86_400_000),
  });
  await createAbsenceOnBehalf(
    { id: teacher.userId, role: "TEACHER", requestId: ids.requestId },
    future.id,
    { membershipId: member.id, reason: "Bận việc gia đình" },
  );
});
test.afterAll(async () => {
  await cleanupFixtures(suffix);
  await owner.$disconnect();
});
test("màn giáo viên điểm danh và duyệt báo vắng ở desktop, 390 px, sáng/tối, Việt/Trung", async ({
  page,
}, info) => {
  test.setTimeout(180_000);
  if (info.project.name === "mobile")
    await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const baseURL = info.project.use.baseURL ?? "http://localhost:3200";
  for (const [locale, theme] of [
    ["vi", "light"],
    ["zh-CN", "dark"],
  ] as const) {
    await page.context().addCookies([
      { name: "locale", value: locale, url: baseURL },
      { name: "theme", value: theme, url: baseURL },
    ]);
    await page.emulateMedia({ colorScheme: theme });
    const label = locale === "vi" ? "Điểm danh" : "考勤";
    await page.goto("/giaovien/diem-danh");
    await expect(
      page.getByRole("heading", { name: label, exact: true }),
    ).toBeVisible();
    // Buổi đang học mở hộp nhắc điểm danh; đóng trước khi đo trang phía sau.
    const lessonAlert = page.getByRole("dialog", {
      name: /đang bắt đầu|即将开始/i,
    });
    if (await lessonAlert.isVisible())
      await lessonAlert.getByRole("button", { name: /Đóng|关闭/ }).click();
    await audit(page);
    await page.screenshot({
      path: `${screenshotRoot}/${info.project.name}-${locale}-${theme}-tasks.png`,
      fullPage: true,
    });
    await page.goto(`/giaovien/lop-hoc/${classId}?tab=diem-danh`);
    await expect(
      page.getByText(locale === "vi" ? "Ma trận chuyên cần" : "考勤表"),
    ).toBeVisible();
    await audit(page);
    await page.screenshot({
      path: `${screenshotRoot}/${info.project.name}-${locale}-${theme}-matrix.png`,
      fullPage: true,
    });
    await page.goto(`/giaovien/diem-danh/${lessonId}`);
    await expect(page.getByRole("radiogroup").first()).toBeVisible();
    await audit(page);
    await page.screenshot({
      path: `${screenshotRoot}/${info.project.name}-${locale}-${theme}-lesson.png`,
      fullPage: true,
    });
    if (locale === "vi") {
      // Lưu xong buổi vẫn ở danh sách để cập nhật trong/sau giờ học.
      await page.getByRole("button", { name: "Lưu điểm danh" }).click();
      await expect(
        page.getByText("Đã lưu, chưa có thay đổi mới"),
      ).toBeVisible();
      await page.goto("/giaovien/diem-danh");
      await expect(page.getByRole("link", { name: "Cập nhật" })).toBeVisible();
      await expect(
        page.getByText("1/1 có mặt").filter({ visible: true }).first(),
      ).toBeVisible();
      // Tên học viên trong buổi là link tới hồ sơ; còn thay đổi chưa lưu thì
      // hỏi trước, chọn "Rời trang" thì mở đúng hồ sơ học viên đó.
      await page.goto(`/giaovien/diem-danh/${lessonId}`);
      const studentLink = page.getByRole("link", {
        name: "Học viên attendance-ui",
        exact: true,
      });
      await expect(studentLink).toHaveAttribute(
        "href",
        `/giaovien/hoc-vien/${studentId}`,
      );
      await page.getByRole("radio").nth(1).click();
      await studentLink.click();
      const leave = page.getByRole("dialog");
      await leave.getByRole("button", { name: "Tiếp tục điểm danh" }).click();
      await expect(leave).toBeHidden();
      await expect(page).toHaveURL(new RegExp(`/diem-danh/${lessonId}$`));
      await studentLink.click();
      await leave.getByRole("button", { name: "Rời trang" }).click();
      await expect(page).toHaveURL(
        new RegExp(`/giaovien/hoc-vien/${studentId}$`),
      );
      await expect(
        page.getByRole("heading", { name: /Học viên attendance-ui/ }),
      ).toBeVisible();
      // Ma trận chuyên cần của lớp cũng dẫn tên học viên tới hồ sơ.
      await page.goto(`/giaovien/lop-hoc/${classId}?tab=diem-danh`);
      await expect(page.getByText("Ma trận chuyên cần")).toBeVisible();
      await expect(
        page.locator(`a[href="/giaovien/hoc-vien/${studentId}"]`),
      ).not.toHaveCount(0);
    }
    await page.goto(`/giaovien/hoc-vien/${studentId}?tab=diem-danh`);
    await expect(
      page.getByRole("heading", { name: /Học viên attendance-ui/ }),
    ).toBeVisible();
    await audit(page);
    await page.screenshot({
      path: `${screenshotRoot}/${info.project.name}-${locale}-${theme}-student.png`,
      fullPage: true,
    });
    await page.goto("/giaovien/diem-danh?tab=bao-vang");
    await page
      .getByRole("button", {
        name: locale === "vi" ? "Từ chối" : "拒绝",
        exact: true,
      })
      .first()
      .click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    // Chờ hiệu ứng mở xong: lúc mờ dần axe báo nhầm tương phản màu.
    await dialog.evaluate((el) =>
      Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)),
    );
    await audit(page);
    await page.screenshot({
      path: `${screenshotRoot}/${info.project.name}-${locale}-${theme}-review.png`,
      fullPage: true,
    });
  }
});
