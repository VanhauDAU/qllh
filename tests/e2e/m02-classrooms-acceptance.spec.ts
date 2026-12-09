import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import {
  createClass,
  createCourse,
  emailTokenFromOutbox,
  provisionTeacher,
} from "@qllh/services";
import {
  cleanupFixtures,
  fixtureAdmin,
  fixtureIds,
  owner,
  resetLoopbackSignInLimit,
  takeOutbox,
} from "../support/m01-fixtures";

const suffix = randomUUID().slice(0, 8);
const ids = fixtureIds(suffix);
const password = `Bac-ha-${suffix}-Lake!`;
const xss = `<img src=x onerror=window.__m02Xss='${suffix}'>`;
let classId: string;
let courseId: string;
const tokens: Record<string, string> = {};

async function signIn(page: Page, label: string) {
  await page.goto(
    `/giaovien/activate?token=${encodeURIComponent(tokens[label]!)}`,
  );
  await page
    .getByRole("textbox", { name: "Số điện thoại" })
    .fill(`+8492${String(Date.now()).slice(-7)}`);
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole("button", { name: "Kích hoạt tài khoản" }).click();
  await expect(
    page
      .locator("[data-sonner-toast]")
      .filter({ hasText: "đã được kích hoạt" }),
  ).toBeVisible();
  await page.goto("/giaovien");
  await page.getByRole("textbox", { name: "Email" }).fill(ids.email(label));
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: `Workspace ${label} ${suffix}` }),
  ).toBeVisible();
}

test.beforeAll(async () => {
  await resetLoopbackSignInLimit();
  const adminId = await fixtureAdmin(suffix);
  let ownerId = "";
  for (const [index, label] of ["a", "b"].entries()) {
    const teacher = await provisionTeacher(
      { id: adminId, role: "ADMIN", requestId: ids.requestId },
      {
        name: `Giáo viên ${label} ${suffix}`,
        email: ids.email(label),
        phoneE164: `+8491${String(Date.now()).slice(-7)}${index}`,
        workspaceName: `Workspace ${label} ${suffix}`,
        workspaceSlug: `e2e-accept-${label}-${suffix}`,
      },
    );
    if (label === "a") ownerId = teacher.userId;
    const payload = await takeOutbox(
      suffix,
      "identity.teacher.activation.requested",
      ids.email(label),
    );
    tokens[label] = String(
      emailTokenFromOutbox("identity.teacher.activation.requested", payload) ??
        "",
    );
  }
  const actor = {
    id: ownerId,
    role: "TEACHER" as const,
    requestId: ids.requestId,
  };
  const course = await createCourse(actor, {
    name: `Khóa XSS ${suffix} ${xss}`,
    description: xss,
  });
  courseId = course.id;
  classId = (
    await createClass(actor, {
      courseId,
      name: `Lớp XSS ${suffix} ${xss}`,
      description: xss,
      capacity: 5,
      mode: "ONLINE",
      baseFee: "0",
      timezone: "Asia/Ho_Chi_Minh",
    })
  ).id;
});

test.afterAll(async () => {
  await cleanupFixtures(suffix);
  await owner.$disconnect();
});

test("AT-004/036: tên và mô tả là text, giáo viên khác không đọc được lớp", async ({
  page,
  browser,
}) => {
  await signIn(page, "a");
  await page.goto("/giaovien/khoa-hoc");
  await expect(
    page.getByText(`Khóa XSS ${suffix}`, { exact: false }),
  ).toBeVisible();
  await page.goto(`/giaovien/lop-hoc/${classId}`);
  await expect(
    page.getByText(`Lớp XSS ${suffix}`, { exact: false }),
  ).toBeVisible();
  await page
    .getByRole("navigation", { name: "Lớp học" })
    .getByRole("link", { name: "Cài đặt lớp" })
    .click();
  await expect(page.getByRole("textbox", { name: "Mô tả" })).toHaveValue(xss);
  expect(
    await page.evaluate(
      () => (window as Window & { __m02Xss?: string }).__m02Xss,
    ),
  ).toBeUndefined();
  await expect(page.locator("img[onerror]")).toHaveCount(0);

  const foreign = await browser.newContext({
    baseURL: new URL(page.url()).origin,
  });
  try {
    const foreignPage = await foreign.newPage();
    await signIn(foreignPage, "b");
    const response = await foreignPage.request.get(
      `/api/m02/classes/${classId}`,
    );
    expect(response.status()).toBe(404);
    const body = await response.text();
    expect(body).toContain("CLASS_NOT_FOUND");
    expect(body).not.toContain(classId);
    expect(body).not.toContain(xss);
    const courses = await foreignPage.request.get("/api/m02/courses");
    expect(await courses.text()).not.toContain(courseId);
  } finally {
    await foreign.close();
  }
});

test.fixme("AT-004: GET /api/m02/courses/[courseId] trả 404 không payload sau khi nhánh UI được merge", async ({
  page,
}) => {
  await page.goto("/giaovien");
  await page.getByRole("textbox", { name: "Email" }).fill(ids.email("b"));
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: `Workspace b ${suffix}` }),
  ).toBeVisible();
  const response = await page.request.get(`/api/m02/courses/${courseId}`);
  expect(response.status()).toBe(404);
  const body = await response.text();
  expect(body).toContain("COURSE_NOT_FOUND");
  expect(body).not.toContain(courseId);
  expect(body).not.toContain(xss);
});
