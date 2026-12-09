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
import { m03Class, m03Membership, m03Student } from "../support/m03-fixtures";

const suffix = randomUUID().slice(0, 8);
const ids = fixtureIds(suffix);
const password = `Hoc-vien-${suffix}-Lake!`;
let studentId = "";
test.beforeAll(async () => {
  const teacher = await activeTeacher(suffix, "students-ui", password);
  const klass = await m03Class(owner, {
    workspaceId: teacher.workspaceId,
    teacherId: teacher.userId,
    tag: suffix,
  });
  const created = await m03Student(owner, {
    workspaceId: teacher.workspaceId,
    suffix,
    name: "ui",
    code: `HV${suffix}`,
  });
  studentId = created.student.id;
  await m03Membership(owner, {
    workspaceId: teacher.workspaceId,
    classId: klass.id,
    studentId,
    joinedAt: new Date("2026-01-01T00:00:00Z"),
  });
});
test.afterAll(async () => {
  await cleanupFixtures(suffix);
  await owner.$disconnect();
});
test("teacher opens student list and eight tabs at mobile width", async ({
  page,
}, testInfo) => {
  test.setTimeout(90_000);
  if (testInfo.project.name === "mobile")
    await page.setViewportSize({ width: 390, height: 844 });
  await resetLoopbackSignInLimit();
  await page.goto("/giaovien");
  await page
    .getByRole("textbox", { name: "Email" })
    .fill(ids.email("students-ui"));
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Đăng nhập", exact: true }),
  ).toHaveCount(0);
  await page.goto("/giaovien/hoc-vien");
  await expect(page.getByRole("link", { name: "Học viên ui" })).toBeVisible();
  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa"])
    .analyze();
  expect(
    result.violations.filter((v) =>
      ["serious", "critical"].includes(v.impact ?? ""),
    ),
  ).toEqual([]);
  await page.goto(`/giaovien/hoc-vien/${studentId}`);
  for (const tab of [
    "overview",
    "classes",
    "history",
    "attendance",
    "assignments",
    "tuition",
    "notes",
    "changes",
  ]) {
    await page.goto(`/giaovien/hoc-vien/${studentId}?tab=${tab}`);
    await expect(
      page
        .getByRole("navigation", { name: "Học viên" })
        .locator('a[aria-current="page"]'),
    ).toHaveCount(1);
  }
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
