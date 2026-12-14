import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { activateStudent } from "@qllh/backend/m02";
import { instantToLocal } from "@qllh/domain";
import { hashToken, issueClassInvitations, m02TokenLink } from "@qllh/services";
import {
  activeTeacher,
  cleanupFixtures,
  fixtureIds,
  owner,
  resetLoopbackSignInLimit,
} from "../support/m01-fixtures";
import { m03Class, m03Lesson } from "../support/m03-fixtures";

/*
 * E2E lịch học (M03-08): giáo viên tạo lịch lặp → xem trước → tạo và công bố
 * qua giao diện; học viên thấy buổi đã công bố và "Vào lớp" trong cửa sổ được
 * chuyển tới link họp (303), không lộ link trong HTML. Kiểm a11y, tràn ngang
 * 390 px, Việt/Trung và Sáng/Tối.
 */
const suffix = randomUUID().slice(0, 8);
const ids = fixtureIds(suffix);
const teacherPassword = `Lichhoc-${suffix}-A!`;
const studentPassword = `Hocvien-${suffix}-B!`;
const studentEmail = ids.email("schedule-student");
const MEETING = "https://meet.example.invalid/m03-schedule-e2e";
const TZ = "Asia/Ho_Chi_Minh";
const screenshotRoot = "tests/e2e/screenshots/m03-schedule";
let teacher: { userId: string; workspaceId: string };
let classId = "";
let soonLessonId = "";

async function signIn(page: Page, portal: string, email: string, pw: string) {
  await resetLoopbackSignInLimit();
  await page.goto(portal);
  await page.getByRole("textbox", { name: "Email" }).fill(email);
  await page.locator('input[name="password"]').fill(pw);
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
  const axe = new AxeBuilder({ page }).withTags([
    "wcag2a",
    "wcag2aa",
    "wcag21aa",
  ]);
  if (await page.getByRole("dialog").count()) axe.include('[role="dialog"]');
  const report = await axe.analyze();
  expect(
    report.violations
      .filter((v) => v.impact === "serious" || v.impact === "critical")
      .map((v) => ({
        id: v.id,
        // Kèm HTML và lý do để log CI đủ chẩn đoán, không cần trace.
        nodes: v.nodes.map((n) => ({
          target: n.target,
          html: n.html,
          why: n.failureSummary,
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
  teacher = await activeTeacher(suffix, "schedule-ui", teacherPassword);
  const klass = await m03Class(owner, {
    workspaceId: teacher.workspaceId,
    teacherId: teacher.userId,
    tag: suffix,
    meetingUrl: MEETING,
  });
  classId = klass.id;
  // Học viên thật (đăng nhập được) qua lời mời M02.
  const issued = await issueClassInvitations(
    { id: teacher.userId, role: "TEACHER", requestId: ids.requestId },
    classId,
    { recipients: [{ email: studentEmail, name: "Học viên lịch học" }] },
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
      name: "Học viên lịch học",
      phoneE164: `+846${Date.now().toString().slice(-8)}`,
      password: studentPassword,
      locale: "vi",
      timezone: TZ,
    },
    new Headers(),
  );
  expect(activated.enrolled).toBe(true);
  // Buổi bắt đầu sau 5 phút: đã trong cửa sổ vào lớp (−15 phút).
  const soon = await m03Lesson(owner, {
    workspaceId: teacher.workspaceId,
    classId,
    teacherId: teacher.userId,
    startsAt: new Date(Date.now() + 5 * 60_000),
    meetingUrl: MEETING,
  });
  soonLessonId = soon.id;
});

test.afterAll(async () => {
  await cleanupFixtures(suffix);
  await owner.$disconnect();
});

test("giáo viên ẩn và hiện lại buổi đã hủy trong lịch của lớp", async ({
  page,
  baseURL,
}, info) => {
  const klass = await m03Class(owner, {
    workspaceId: teacher.workspaceId,
    teacherId: teacher.userId,
    tag: `${suffix}h`,
  });
  const lesson = await m03Lesson(owner, {
    workspaceId: teacher.workspaceId,
    classId: klass.id,
    teacherId: teacher.userId,
    startsAt: new Date(Date.now() + 60 * 60_000),
    status: "CANCELLED",
  });
  await signIn(page, "/giaovien", ids.email("schedule-ui"), teacherPassword);
  const mobile = info.project.name === "mobile";
  if (mobile) await page.setViewportSize({ width: 390, height: 844 });
  await page.context().addCookies([
    { name: "locale", value: mobile ? "zh-CN" : "vi", url: baseURL },
    { name: "theme", value: mobile ? "dark" : "light", url: baseURL },
  ]);
  const schedule = `/giaovien/lop-hoc/${klass.id}?tab=lich-hoc`;
  await page.goto(schedule);
  const menu = page.getByRole("button", {
    name: mobile
      ? `课次 ${lesson.code} 的操作`
      : `Thao tác cho buổi ${lesson.code}`,
  });
  const lessonLink = page.getByRole("link").filter({ hasText: lesson.code });
  await menu.click();
  await page
    .getByRole("menuitem", { name: mobile ? "从课表隐藏" : "Ẩn khỏi lịch" })
    .click();
  await expect(lessonLink).toHaveCount(0);
  await page.getByRole("tab", { name: mobile ? /^已隐藏/ : /^Đã ẩn/ }).click();
  await expect(lessonLink).toBeVisible();
  await audit(page);

  await lessonLink.click();
  await expect(page).toHaveURL(new RegExp(`/giaovien/buoi-hoc/${lesson.id}$`));
  await menu.click();
  await page
    .getByRole("menuitem", {
      name: mobile ? "重新显示在课表中" : "Hiện lại trên lịch",
    })
    .click();
  await expect(
    page.getByText(mobile ? "已重新显示在课表中" : "Đã hiện lại trên lịch"),
  ).toBeVisible();
  await page.goto(schedule);
  await expect(lessonLink).toBeVisible();
  await expect(
    page.getByText(mobile ? "已取消" : "Đã hủy").first(),
  ).toBeVisible();
});

test("giáo viên tạo và công bố lịch lặp, học viên thấy buổi và vào lớp", async ({
  page,
  browser,
}, info) => {
  test.setTimeout(240_000);
  const mobile = info.project.name === "mobile";
  if (mobile) await page.setViewportSize({ width: 390, height: 844 });
  const baseURL = info.project.use.baseURL ?? "http://localhost:3000";

  // --- Giáo viên: tạo lịch lặp 3 buổi, bắt đầu sau 14 ngày, 08:00 giờ lớp.
  await signIn(page, "/giaovien", ids.email("schedule-ui"), teacherPassword);
  const first = new Date(Date.now() + 14 * 86_400_000);
  const startDate = instantToLocal(first, TZ).date;
  const weekday = new Intl.DateTimeFormat("vi-VN", {
    weekday: "long",
    timeZone: TZ,
  }).format(first);
  await page.goto(`/giaovien/lop-hoc/${classId}?tab=lich-hoc`);
  await page
    .getByRole("button", { name: "Tạo lịch lặp" })
    .filter({ visible: true })
    .first()
    .click();
  const dialog = page.getByRole("dialog");
  await expect(
    dialog.getByRole("heading", { name: "Tạo lịch lặp" }),
  ).toBeVisible();
  await dialog
    .getByRole("button", { name: new RegExp(`^${weekday}$`, "i") })
    .click();
  await dialog.getByLabel("Bắt đầu từ ngày").fill(startDate);
  await dialog.getByLabel("Giờ bắt đầu").fill("08:00");
  await dialog.getByRole("spinbutton", { name: "Sau số buổi" }).fill("3");
  await dialog.getByRole("button", { name: "Xem trước" }).click();
  await expect(dialog.getByText("3 buổi sẽ được tạo")).toBeVisible();
  await audit(page);
  await page.screenshot({
    path: `${screenshotRoot}/${info.project.name}-vi-light-preview.png`,
    fullPage: true,
  });
  await dialog.getByRole("button", { name: "Tạo và công bố" }).click();
  await expect(
    page.getByText("Đã tạo 3 buổi (3 đã công bố, 0 nháp)."),
  ).toBeVisible({ timeout: 30_000 });
  const created = await owner.lesson.findMany({
    where: { classId, startsAt: { gte: new Date(Date.now() + 86_400_000) } },
    orderBy: { startsAt: "asc" },
  });
  expect(created.map((row) => row.status)).toEqual([
    "SCHEDULED",
    "SCHEDULED",
    "SCHEDULED",
  ]);
  // 08:00 giờ Việt Nam đúng instant, cách nhau đúng 7 ngày.
  expect(instantToLocal(created[0]!.startsAt, TZ)).toMatchObject({
    date: startDate,
    time: "08:00",
  });
  expect(created[1]!.startsAt.getTime() - created[0]!.startsAt.getTime()).toBe(
    7 * 86_400_000,
  );

  // Tab Lịch học ở hai locale/theme.
  for (const [locale, theme] of [
    ["vi", "light"],
    ["zh-CN", "dark"],
  ] as const) {
    await page.context().addCookies([
      { name: "locale", value: locale, url: baseURL },
      { name: "theme", value: theme, url: baseURL },
    ]);
    await page.emulateMedia({ colorScheme: theme });
    await page.goto(`/giaovien/lop-hoc/${classId}?tab=lich-hoc`);
    await expect(
      page
        .getByRole("button", {
          name: locale === "vi" ? "Tạo lịch lặp" : "创建每周课表",
        })
        .filter({ visible: true })
        .first(),
    ).toBeVisible();
    await audit(page);
    await page.screenshot({
      path: `${screenshotRoot}/${info.project.name}-${locale}-${theme}-class-schedule.png`,
      fullPage: true,
    });
  }

  // --- Học viên: phiên riêng.
  const context = await browser.newContext({
    baseURL,
    ...(mobile ? { viewport: { width: 390, height: 844 } } : {}),
  });
  const student = await context.newPage();
  try {
    await signIn(student, "/hocvien", studentEmail, studentPassword);
    const from = new Date(Date.now() - 86_400_000).toISOString();
    const to = new Date(Date.now() + 40 * 86_400_000).toISOString();
    const response = await student.request.get(
      `/api/m03/me/lessons?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
    );
    expect(response.ok()).toBe(true);
    const body = await response.text();
    // Đủ buổi đã công bố, không có link họp trong JSON.
    for (const row of [...created, { id: soonLessonId }])
      expect(body).toContain(row.id);
    expect(body).not.toContain("meet.example");

    for (const [locale, theme] of [
      ["vi", "light"],
      ["zh-CN", "dark"],
    ] as const) {
      await context.addCookies([
        { name: "locale", value: locale, url: baseURL },
        { name: "theme", value: theme, url: baseURL },
      ]);
      await student.emulateMedia({ colorScheme: theme });
      await student.goto("/hocvien/lich-hoc");
      const join = student
        .getByRole("link", { name: locale === "vi" ? "Vào lớp" : "进入课堂" })
        .filter({ visible: true })
        .first();
      await expect(join).toBeVisible();
      expect(await student.content()).not.toContain("meet.example");
      await audit(student);
      await student.screenshot({
        path: `${screenshotRoot}/${info.project.name}-${locale}-${theme}-student.png`,
        fullPage: true,
      });
    }
    // "Vào lớp": server kiểm tra cửa sổ rồi 303 tới link họp.
    const joined = await student.request.get(
      `/api/m03/lessons/${soonLessonId}/join`,
      { maxRedirects: 0 },
    );
    expect(joined.status()).toBe(303);
    expect(joined.headers().location).toBe(MEETING);
    // Buổi còn 14 ngày: chưa mở → về trang chờ, không có link.
    const early = await student.request.get(
      `/api/m03/lessons/${created[0]!.id}/join`,
      { maxRedirects: 0 },
    );
    expect(early.status()).toBe(303);
    expect(early.headers().location).toContain(
      `/hocvien/lich-hoc/vao-lop/${created[0]!.id}`,
    );
  } finally {
    await context.close();
  }
});

test("biểu mẫu giáo viên và học viên vừa màn hình 320 px", async ({
  page,
  browser,
}, info) => {
  test.skip(info.project.name !== "mobile", "Kiểm tra màn hình hẹp");
  await page.setViewportSize({ width: 320, height: 640 });
  const baseURL = info.project.use.baseURL!;
  await signIn(page, "/giaovien", ids.email("schedule-ui"), teacherPassword);
  await page.goto(`/giaovien/lop-hoc/${classId}?tab=lich-hoc`);
  await page
    .getByRole("button", { name: "Tạo lịch lặp" })
    .filter({ visible: true })
    .first()
    .click();

  const dialog = page.getByRole("dialog");
  const start = dialog.getByLabel("Bắt đầu từ ngày");
  const time = dialog.getByLabel("Giờ bắt đầu");
  const duration = dialog.getByLabel("Thời lượng (phút)");
  const repeat = dialog.getByRole("combobox", { name: "Lặp lại" });
  const ends = dialog.getByRole("combobox", { name: "Kết thúc" });
  await start.fill("2026-12-12");
  await time.fill("21:30");
  await duration.fill("90");
  await ends.selectOption("until");
  const until = dialog.getByLabel("Vào ngày");
  await until.fill("2027-01-12");
  await audit(page);

  const popup = (await dialog.boundingBox())!;
  for (const control of [start, time, duration, repeat, ends, until]) {
    await expect(control).toHaveCSS("font-size", "16px");
    const bounds = (await control.boundingBox())!;
    expect(bounds.width).toBeGreaterThan(0);
    expect(bounds.height).toBeGreaterThanOrEqual(44);
    expect(bounds.x).toBeGreaterThan(popup.x);
    expect(bounds.x + bounds.width).toBeLessThan(popup.x + popup.width);
  }

  const cancel = (await dialog
    .getByRole("button", { name: "Hủy" })
    .boundingBox())!;
  const preview = (await dialog
    .getByRole("button", { name: "Xem trước" })
    .boundingBox())!;
  expect(Math.abs(cancel.y - preview.y)).toBeLessThan(1);
  await page.screenshot({ path: info.outputPath("recurrence-vi-light.png") });

  const membership = await owner.membership.findFirstOrThrow({
    where: { classId },
    select: { id: true },
  });
  const studentContext = await browser.newContext({
    baseURL,
    viewport: { width: 320, height: 640 },
    isMobile: true,
    hasTouch: true,
  });
  const student = await studentContext.newPage();
  try {
    await signIn(student, "/hocvien", studentEmail, studentPassword);
    await studentContext.addCookies([
      { name: "locale", value: "zh-CN", url: baseURL },
      { name: "theme", value: "system", url: baseURL },
    ]);
    await student.emulateMedia({ colorScheme: "dark" });
    await student.goto(`/hocvien/lop-hoc/${membership.id}?tab=yeu-cau`);
    await expect(student.locator("html")).toHaveCSS("color-scheme", "dark");
    const kind = student.getByRole("combobox", { name: "申请", exact: true });
    const date = student.getByLabel("生效日期");
    const reason = student.getByLabel("原因");
    await kind.selectOption("WITHDRAW");
    await date.fill("2027-01-12");
    await reason.fill("表单显示测试");
    await expect(date).toHaveValue("2027-01-12");
    for (const control of [kind, date, reason]) {
      await expect(control).toHaveCSS("font-size", "16px");
      const bounds = (await control.boundingBox())!;
      expect(bounds.height).toBeGreaterThanOrEqual(44);
      expect(bounds.x + bounds.width).toBeLessThan(320);
    }
    await audit(student);
    await student.screenshot({ path: info.outputPath("requests-zh-dark.png") });
  } finally {
    await studentContext.close();
  }
});

test("thẻ buổi tiếp theo trên trang Tổng quan không bị cắt trên điện thoại", async ({
  page,
  baseURL,
}) => {
  const className = "Lớp Lập Trình Website Online + Offline và thực hành dự án";
  const lessonTitle =
    "Website là gì? Internet hoạt động như thế nào khi có nhiều thiết bị cùng kết nối?";
  const [klass, lesson] = await Promise.all([
    owner.classroom.findUniqueOrThrow({ where: { id: classId } }),
    owner.lesson.findUniqueOrThrow({ where: { id: soonLessonId } }),
  ]);
  await owner.classroom.update({
    where: { id: classId },
    data: { name: className },
  });
  await owner.lesson.update({
    where: { id: soonLessonId },
    data: { title: lessonTitle },
  });
  try {
    await signIn(page, "/hocvien", studentEmail, studentPassword);
    for (const [width, locale, theme] of [
      [428, "vi", "light"],
      [320, "zh-CN", "dark"],
    ] as const) {
      await page.setViewportSize({ width, height: 820 });
      await page.context().addCookies([
        { name: "locale", value: locale, url: baseURL! },
        { name: "theme", value: theme, url: baseURL! },
      ]);
      await page.goto("/hocvien");
      const hero = page.locator("[data-mascot-area]").first();
      const card = hero
        .locator("section")
        .filter({
          has: page.getByRole("link", { name: className, exact: true }),
        });
      await expect(card.getByText(lessonTitle, { exact: false })).toBeVisible();
      const bounds = await card.evaluate((element) => ({
        card: element.getBoundingClientRect().right,
        hero: element.closest("[data-mascot-area]")!.getBoundingClientRect()
          .right,
        contentFits: element.scrollWidth <= element.clientWidth + 1,
      }));
      expect(bounds.card).toBeLessThan(bounds.hero - 10);
      expect(bounds.contentFits).toBe(true);
      await audit(page);
    }
  } finally {
    await owner.lesson.update({
      where: { id: soonLessonId },
      data: { title: lesson.title },
    });
    await owner.classroom.update({
      where: { id: classId },
      data: { name: klass.name },
    });
  }
});
