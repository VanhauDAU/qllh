import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { activateStudent } from "@qllh/backend/m02";
import { issueClassInvitations, m02TokenLink, hashToken } from "@qllh/services";
import {
  activeTeacher,
  cleanupFixtures,
  fixtureIds,
  owner,
  resetLoopbackSignInLimit,
} from "../support/m01-fixtures";
import { m03Class, m03Lesson } from "../support/m03-fixtures";
const suffix = randomUUID().slice(0, 8);
const ids = fixtureIds(suffix);
const teacherPassword = `Giaovien-${suffix}-A!`;
const studentPassword = `Hocvien-${suffix}-A!`;
const studentEmail = ids.email("member-student");
const screenshotRoot = "tests/e2e/screenshots/m03-attendance";
let membershipId = "";
let classId = "";
test.beforeAll(async () => {
  const teacher = await activeTeacher(
    suffix,
    "attendance-member",
    teacherPassword,
  );
  const klass = await m03Class(owner, {
    workspaceId: teacher.workspaceId,
    teacherId: teacher.userId,
    tag: suffix,
  });
  classId = klass.id;
  const result = await issueClassInvitations(
    { id: teacher.userId, role: "TEACHER", requestId: ids.requestId },
    classId,
    { recipients: [{ email: studentEmail, name: "Học viên chuyên cần" }] },
  );
  expect(result.results[0]?.outcome).toBe("ISSUED");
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
      name: "Học viên chuyên cần",
      phoneE164: `+847${Date.now().toString().slice(-8)}`,
      password: studentPassword,
      locale: "vi",
      timezone: "Asia/Ho_Chi_Minh",
    },
    new Headers(),
  );
  expect(activated.enrolled).toBe(true);
  const member = await owner.membership.findFirstOrThrow({
    where: {
      workspaceId: teacher.workspaceId,
      classId,
      student: { user: { email: studentEmail } },
    },
  });
  membershipId = member.id;
  const old = new Date("2026-01-01T00:00:00Z");
  await owner.membershipChange.create({
    data: {
      workspaceId: teacher.workspaceId,
      membershipId,
      toStatus: "ACTIVE",
      source: "TEACHER_ADDED",
      effectiveAt: old,
      recordedAt: old,
    },
  });
  const past = await m03Lesson(owner, {
    workspaceId: teacher.workspaceId,
    classId,
    teacherId: teacher.userId,
    startsAt: new Date(Date.now() - 3_600_000),
  });
  const future = await m03Lesson(owner, {
    workspaceId: teacher.workspaceId,
    classId,
    teacherId: teacher.userId,
    startsAt: new Date(Date.now() + 7 * 86_400_000),
  });
  expect(future.id).toBeTruthy();
  const roster = await owner.attendanceRoster.create({
    data: {
      workspaceId: teacher.workspaceId,
      lessonId: past.id,
      membershipId,
      eligible: true,
      asOf: past.startsAt,
    },
  });
  const now = new Date();
  await owner.attendance.create({
    data: {
      workspaceId: teacher.workspaceId,
      rosterId: roster.id,
      status: "PRESENT",
      recordedById: teacher.userId,
      recordedAt: now,
      firstRecordedAt: now,
    },
  });
});
test.afterAll(async () => {
  await cleanupFixtures(suffix);
  await owner.$disconnect();
});
test("học viên xem chuyên cần và báo vắng ở desktop/390 px, Việt/Trung và Sáng/Tối", async ({
  page,
}, info) => {
  test.setTimeout(150_000);
  if (info.project.name === "mobile")
    await page.setViewportSize({ width: 390, height: 844 });
  await resetLoopbackSignInLimit();
  await page.goto("/hocvien");
  await page.getByRole("textbox", { name: "Email" }).fill(studentEmail);
  await page.locator('input[name="password"]').fill(studentPassword);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Đăng nhập", exact: true }),
  ).toHaveCount(0);
  // Học viên gửi báo vắng thật cho buổi sắp tới (chỉ một lần mỗi dự án).
  await page.goto(`/hocvien/lop-hoc/${membershipId}?tab=bao-vang`);
  await page.locator('main input[type="checkbox"]').first().check();
  await page
    .getByRole("textbox", { name: "Lý do báo vắng" })
    .fill("Bận việc gia đình");
  await page.getByRole("button", { name: /Gửi báo vắng \(1\)/ }).click();
  await expect(
    page.getByText("Đã gửi báo vắng. Giáo viên sẽ xem và phản hồi."),
  ).toBeVisible();
  await expect(page.getByText("Chờ duyệt").first()).toBeVisible();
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
    for (const tab of ["chuyen-can", "bao-vang"] as const) {
      await page.goto(`/hocvien/lop-hoc/${membershipId}?tab=${tab}`);
      await expect(page.locator("main")).toBeVisible();
      const report = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze();
      expect(
        report.violations
          .filter((v) => v.impact === "serious" || v.impact === "critical")
          .map((v) => ({ id: v.id, targets: v.nodes.map((n) => n.target) })),
      ).toEqual([]);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
      ).toBe(true);
      await page.screenshot({
        path: `${screenshotRoot}/${info.project.name}-${locale}-${theme}-${tab}.png`,
        fullPage: true,
      });
    }
  }
});
