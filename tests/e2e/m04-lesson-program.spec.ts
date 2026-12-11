import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { activateStudent } from "@qllh/backend/m02";
import {
  hashToken,
  issueClassInvitations,
  m02TokenLink,
  saveLessonPlan,
} from "@qllh/services";
import {
  activeTeacher,
  cleanupFixtures,
  fixtureIds,
  owner,
  resetLoopbackSignInLimit,
} from "../support/m01-fixtures";
import { m03Class, m03Lesson } from "../support/m03-fixtures";
import {
  cleanupM04,
  m04Document,
  m04Root,
  m04Share,
} from "../support/m04-fixtures";

/*
 * E2E tab Chương trình (ADR 0013 đợt 3): `?tab=tai-lieu` chuyển sang
 * `chuong-trinh`; giáo viên soạn tổng quan và giáo án (tự lưu, tải lại vẫn
 * còn); học viên chỉ đọc, không thấy ghi chú riêng. Kiểm a11y, tràn ngang ở
 * 375/768/1440 px, Việt/Trung và Sáng/Tối; ảnh ở
 * tests/e2e/screenshots/m04-lesson-program.
 */
const suffix = randomUUID().slice(0, 8);
const ids = fixtureIds(suffix);
const teacherPassword = `Chuongtrinh-${suffix}-A!`;
const studentPassword = `Hocvien-${suffix}-B!`;
const studentEmail = ids.email("program-student");
const TZ = "Asia/Ho_Chi_Minh";
const screenshotRoot = "tests/e2e/screenshots/m04-lesson-program";
const SECRET = `Ghi chú bí mật ${suffix}`;
let teacher: { userId: string; workspaceId: string };
let classId = "";
let membershipId = "";
let emptyLessonCode = "";
let sharedName = "";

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
  teacher = await activeTeacher(suffix, "program-ui", teacherPassword);
  const actor = {
    id: teacher.userId,
    role: "TEACHER" as const,
    requestId: ids.requestId,
  };
  const klass = await m03Class(owner, {
    workspaceId: teacher.workspaceId,
    teacherId: teacher.userId,
    tag: suffix,
  });
  classId = klass.id;
  const issued = await issueClassInvitations(actor, classId, {
    recipients: [{ email: studentEmail, name: "Học viên chương trình" }],
  });
  expect(issued.results[0]?.outcome).toBe("ISSUED");
  const invitation = await owner.invitation.findFirstOrThrow({
    where: { workspaceId: teacher.workspaceId, emailNormalized: studentEmail },
  });
  const token = new URL(
    m02TokenLink(
      "m02.invitation.issued",
      invitation.id,
      invitation.tokenVersion,
    )!,
  ).searchParams.get("token")!;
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
      name: "Học viên chương trình",
      phoneE164: `+847${Date.now().toString().slice(-8)}`,
      password: studentPassword,
      locale: "vi",
      timezone: TZ,
    },
    new Headers(),
  );
  expect(activated.enrolled).toBe(true);
  membershipId = (
    await owner.membership.findFirstOrThrow({
      where: { classId, student: { user: { email: studentEmail } } },
    })
  ).id;

  const base = { workspaceId: teacher.workspaceId, teacherId: teacher.userId };
  await m04Root(owner, teacher.workspaceId, teacher.userId);
  sharedName = `Giáo trình lớp ${suffix}`;
  const shared = await m04Document(owner, { ...base, name: sharedName });
  await m04Share(owner, { ...base, versionId: shared.version.id, classId });

  const day = 24 * 3_600_000;
  const ready = await m03Lesson(owner, {
    ...base,
    classId,
    startsAt: new Date(Date.now() + 2 * day),
  });
  const empty = await m03Lesson(owner, {
    ...base,
    classId,
    startsAt: new Date(Date.now() + 9 * day),
  });
  emptyLessonCode = empty.code;
  await saveLessonPlan(actor, ready.id, {
    title: `Bài 5 — Hỏi đường ${suffix}`,
    objectives: "Hỏi và chỉ đường bằng 5 mẫu câu.",
    steps: [
      { title: "Khởi động", minutes: 10, note: "Trò chơi bản đồ" },
      { title: "Bài mới", minutes: 40, note: "" },
      { title: "Luyện tập theo cặp", minutes: 30, note: "" },
    ],
    content: "Từ vựng: rẽ trái, rẽ phải, đi thẳng.\nMẫu câu: … ở đâu?",
    preparation: "Bản đồ in A3",
    studentNotes: "Học thuộc 5 mẫu câu, làm bài 3 trang 42.",
    teacherNote: SECRET,
    expectedVersion: 0,
  });
});

test.afterAll(async () => {
  await cleanupM04(owner, [teacher.workspaceId]);
  await cleanupFixtures(suffix);
  await owner.$disconnect();
});

const VIEWPORTS = [
  { name: "375", width: 375, height: 812 },
  { name: "768", width: 768, height: 1024 },
  { name: "1440", width: 1440, height: 900 },
];

test("giáo viên soạn tổng quan và giáo án; học viên chỉ đọc", async ({
  page,
  browser,
}, info) => {
  test.skip(info.project.name !== "desktop", "tự đổi khung nhìn bên trong");
  test.setTimeout(300_000);
  const baseURL = info.project.use.baseURL ?? "http://localhost:3000";
  await signIn(page, "/giaovien", ids.email("program-ui"), teacherPassword);

  // Q09: tab cũ "Tài liệu" chuyển sang "Chương trình".
  await page.goto(`/giaovien/lop-hoc/${classId}?tab=tai-lieu`);
  await expect(page).toHaveURL(/tab=chuong-trinh/);
  const syllabus = page.getByRole("textbox", {
    name: "Tổng quan chương trình",
  });
  await syllabus.fill(`Khóa 24 buổi, mục tiêu A2 ${suffix}.`);
  await expect(page.getByRole("status").getByText("Đã lưu")).toBeVisible({
    timeout: 10_000,
  });
  await expect(page.getByRole("link", { name: sharedName })).toBeVisible();

  // Soạn giáo án buổi chưa có: tự lưu, tải lại vẫn còn.
  await page
    .getByRole("button", { name: new RegExp(`Buổi ${emptyLessonCode}`) })
    .first()
    .click();
  await expect(page).toHaveURL(/buoi=/);
  const title = page.getByRole("textbox", { name: "Tên bài", exact: true });
  await title.fill(`Bài 6 — Mua sắm ${suffix}`);
  await page.getByRole("button", { name: "Thêm bước" }).first().click();
  await page
    .getByRole("textbox", { name: "Tên bước 1" })
    .fill("Khởi động bằng ảnh");
  await page
    .getByRole("textbox", { name: "Ghi chú riêng" })
    .fill("Nhắc nhóm 2");
  await expect(
    page.getByRole("status").getByText("Đã lưu").first(),
  ).toBeVisible({ timeout: 10_000 });
  await page.reload();
  await expect(
    page.getByRole("textbox", { name: "Tên bài", exact: true }),
  ).toHaveValue(`Bài 6 — Mua sắm ${suffix}`);
  await expect(page.getByRole("textbox", { name: "Tên bước 1" })).toHaveValue(
    "Khởi động bằng ảnh",
  );

  // Ảnh + a11y: mọi khung nhìn, Việt/Sáng và Trung/Tối.
  for (const [locale, theme] of [
    ["vi", "light"],
    ["zh-CN", "dark"],
  ] as const) {
    await page.context().addCookies([
      { name: "locale", value: locale, url: baseURL },
      { name: "theme", value: theme, url: baseURL },
    ]);
    await page.emulateMedia({ colorScheme: theme });
    for (const viewport of VIEWPORTS) {
      await page.setViewportSize(viewport);
      await page.goto(`/giaovien/lop-hoc/${classId}?tab=chuong-trinh`);
      await expect(page.getByRole("link", { name: sharedName })).toBeVisible();
      await audit(page);
      await page.screenshot({
        path: `${screenshotRoot}/teacher-${viewport.name}-${locale}-${theme}-overview.png`,
        fullPage: true,
      });
      await page
        .getByRole("button", { name: new RegExp(`Hỏi đường ${suffix}`) })
        .first()
        .click();
      await expect(page).toHaveURL(/buoi=/);
      // Giáo viên thấy ghi chú riêng trong ô nhập của mình.
      await expect
        .poll(() =>
          page.evaluate(
            (secret) =>
              [...document.querySelectorAll("textarea")].some(
                (area) => area.value === secret,
              ),
            SECRET,
          ),
        )
        .toBe(true);
      await audit(page);
      await page.screenshot({
        path: `${screenshotRoot}/teacher-${viewport.name}-${locale}-${theme}-lesson.png`,
        fullPage: true,
      });
    }
  }

  // Học viên: chỉ đọc, không thấy ghi chú riêng.
  const context = await browser.newContext();
  const student = await context.newPage();
  await signIn(student, "/hocvien", studentEmail, studentPassword);
  await student.goto(`/hocvien/lop-hoc/${membershipId}?tab=tai-lieu`);
  await expect(student).toHaveURL(/tab=chuong-trinh/);
  await expect(
    student.getByText(`Khóa 24 buổi, mục tiêu A2 ${suffix}.`),
  ).toBeVisible();
  for (const [locale, theme] of [
    ["vi", "light"],
    ["zh-CN", "dark"],
  ] as const) {
    await context.addCookies([
      { name: "locale", value: locale, url: baseURL },
      { name: "theme", value: theme, url: baseURL },
    ]);
    await student.emulateMedia({ colorScheme: theme });
    for (const viewport of VIEWPORTS) {
      await student.setViewportSize(viewport);
      await student.goto(`/hocvien/lop-hoc/${membershipId}?tab=chuong-trinh`);
      await expect(student.getByText(sharedName)).toBeVisible();
      await audit(student);
      await student.screenshot({
        path: `${screenshotRoot}/student-${viewport.name}-${locale}-${theme}-overview.png`,
        fullPage: true,
      });
      await student
        .getByRole("button", { name: new RegExp(`Hỏi đường ${suffix}`) })
        .first()
        .click();
      await expect(
        student.getByText(`Bài 5 — Hỏi đường ${suffix}`).first(),
      ).toBeVisible();
      await expect(student.getByText(SECRET)).toHaveCount(0);
      await expect(student.getByRole("textbox")).toHaveCount(0);
      await audit(student);
      await student.screenshot({
        path: `${screenshotRoot}/student-${viewport.name}-${locale}-${theme}-lesson.png`,
        fullPage: true,
      });
    }
  }
  await context.close();
});
