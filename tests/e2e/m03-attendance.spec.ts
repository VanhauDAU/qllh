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
async function audit(page: Page, scope?: string) {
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
  const axe = new AxeBuilder({ page }).withTags([
    "wcag2a",
    "wcag2aa",
    "wcag21aa",
  ]);
  if (scope) axe.include(scope);
  const report = await axe.analyze();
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
test("hộp nhắc bắt đầu buổi học giữ chữ và nút mở trong khung", async ({
  page,
  baseURL,
}, info) => {
  test.setTimeout(120_000);
  await signIn(page);
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });

  const courseName = "Lập trình website từ cơ bản đến nâng cao";
  const lessonTitle = `Website là gì? Internet hoạt động như thế nào trong ${"HTTPS".repeat(12)}`;
  const code = "B013";
  await page.route("**/api/m03/attendance/alerts", (route) => {
    const now = Date.now();
    return route.fulfill({
      json: {
        data: {
          now: new Date(now).toISOString(),
          lessons: [
            {
              id: lessonId,
              classId,
              code,
              title: lessonTitle,
              startsAt: new Date(now - 60_000).toISOString(),
              endsAt: new Date(now + 3_600_000).toISOString(),
              timezone: "Asia/Ho_Chi_Minh",
              classroom: {
                name: "Lớp Lập Trình Website Online + Offline",
                course: { name: courseName },
              },
            },
          ],
        },
      },
    });
  });

  for (const [locale, theme, title, action] of [
    ["vi", "light", /đang bắt đầu$/, "Mở buổi học"],
    ["zh-CN", "dark", /即将开始$/, "打开课次"],
    ["en", "system", /is starting$/, "Open lesson"],
  ] as const) {
    if (info.project.name === "mobile")
      await page.setViewportSize({
        width: 320,
        height: theme === "system" ? 320 : 640,
      });
    await page.context().addCookies([
      { name: "locale", value: locale, url: baseURL },
      { name: "theme", value: theme, url: baseURL },
    ]);
    await page.goto("/giaovien/diem-danh");

    const dialog = page.getByRole("dialog", { name: title });
    const openLesson = dialog.getByRole("button", { name: action });
    const details = dialog.getByText(
      `${courseName} · ${code} · ${lessonTitle}`,
      {
        exact: true,
      },
    );
    await expect(details).toBeVisible();
    await expect(openLesson).toBeFocused();
    const popupBounds = (await dialog.boundingBox())!;
    const buttonBounds = (await openLesson.boundingBox())!;
    const leftInset = buttonBounds.x - popupBounds.x;
    const rightInset = popupBounds.width - leftInset - buttonBounds.width;
    expect(leftInset).toBeGreaterThanOrEqual(16);
    expect(rightInset).toBeCloseTo(leftInset, 0);
    expect(buttonBounds.y + buttonBounds.height).toBeLessThan(
      page.viewportSize()!.height,
    );
    expect(
      await details.evaluate(
        ({ scrollWidth, clientWidth }) => scrollWidth - clientWidth,
      ),
    ).toBeLessThanOrEqual(1);
    await audit(page, '[data-slot="dialog-content"]');

    if (theme === "system") {
      if (info.project.name === "mobile") {
        await page.keyboard.press("Shift+Tab");
        await page.keyboard.press("End");
        await expect(details).toBeInViewport({ ratio: 0.9 });
      }
      await openLesson.click();
      await expect(page).toHaveURL(
        new RegExp(`/giaovien/buoi-hoc/${lessonId}$`),
      );
    }
  }
});
test("màn giáo viên điểm danh và duyệt báo vắng ở desktop, 390 px, sáng/tối, Việt/Trung", async ({
  page,
}, info) => {
  test.setTimeout(180_000);
  if (info.project.name === "mobile")
    await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  let alertDismissed = false;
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
    // Buổi fixture đang diễn ra nên lần đầu vào cổng, hộp nhắc điểm danh hiện
    // (tải bất đồng bộ). Chờ nó hiện, đóng và chờ đóng hẳn trước khi đo trang
    // phía sau; đã đóng thì trình duyệt này không hiện lại.
    const lessonAlert = page.getByRole("dialog", {
      name: /đang bắt đầu|即将开始/i,
    });
    if (!alertDismissed) {
      await expect(lessonAlert).toBeVisible({ timeout: 15_000 });
      await lessonAlert.getByRole("button", { name: /Đóng|关闭/ }).click();
      await expect(lessonAlert).toBeHidden();
      alertDismissed = true;
    }
    // Hộp nhắc đang mở sẽ ẩn trang khỏi cây trợ năng nên kiểm tra sau khi đóng.
    await expect(
      page.getByRole("heading", { name: label, exact: true }),
    ).toBeVisible();
    await audit(page);
    await page.screenshot({
      path: `${screenshotRoot}/${info.project.name}-${locale}-${theme}-tasks.png`,
      fullPage: true,
    });
    await page.goto(`/giaovien/lop-hoc/${classId}?tab=diem-danh`);
    // Ma trận là vùng có tên (không phụ thuộc chữ tiêu đề hiển thị). Màn rộng:
    // bảng có học viên dẫn tới hồ sơ; điện thoại: danh sách buổi để điểm danh.
    const matrix = page.getByRole("region", {
      name: locale === "vi" ? "Ma trận chuyên cần" : "考勤表",
    });
    await expect(matrix).toBeVisible();
    if (info.project.name === "desktop") {
      await expect(matrix.getByRole("table")).toBeVisible();
      await expect(
        matrix.locator(`a[href="/giaovien/hoc-vien/${studentId}"]`),
      ).toBeVisible();
    } else {
      await expect(
        matrix.locator(`a[href*="${lessonId}"]`).filter({ visible: true }),
      ).not.toHaveCount(0);
    }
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
      // Tỉ lệ có mặt hiện bằng vòng biểu đồ có nhãn (img), không phải chữ.
      await expect(
        page
          .getByRole("img", { name: "1/1 có mặt" })
          .filter({ visible: true })
          .first(),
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
      // Trang vừa chuyển hướng có thể chưa hydrate: bấm tới khi lựa chọn thật
      // sự được ghi nhận (có thay đổi chưa lưu) rồi mới rời trang.
      const otherMark = page.getByRole("radio").nth(1);
      await expect(async () => {
        await otherMark.click();
        await expect(otherMark).toBeChecked({ timeout: 1_000 });
      }).toPass();
      await studentLink.click();
      const leave = page.getByRole("dialog");
      await leave.getByRole("button", { name: "Tiếp tục điểm danh" }).click();
      await expect(leave).toBeHidden();
      // URL cũ /giaovien/diem-danh/<buổi> chuyển sang tab Điểm danh của lớp
      // (ADR 0013); ở lại đúng buổi đang điểm danh.
      await expect(page).toHaveURL(
        new RegExp(`/lop-hoc/${classId}\\?tab=diem-danh&buoi=${lessonId}$`),
      );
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
      await expect(
        page.getByRole("region", { name: "Ma trận chuyên cần" }),
      ).toBeVisible();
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
