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
import {
  m03Class,
  m03Lesson,
  m03Membership,
  m03Student,
} from "../support/m03-fixtures";

/*
 * Một giáo viên, hai thiết bị (AUD3-01, AUD3-02, AUD3-04): không bên nào ghi
 * đè bên kia âm thầm; phần chưa lưu được giữ và giáo viên chọn giá trị.
 */
const suffix = randomUUID().slice(0, 8);
const ids = fixtureIds(suffix);
const password = `Hai-may-${suffix}-Moon!`;
const shots = process.env.E2E_SHOTS;
let classId = "";
let lessonId = "";
const members: string[] = [];

async function signIn(page: Page) {
  await resetLoopbackSignInLimit();
  // Hộp nhắc "buổi đang bắt đầu" không thuộc kịch bản này.
  await page.addLocatorHandler(
    page.getByRole("dialog", { name: /đang bắt đầu/i }),
    (dialog) => dialog.getByRole("button", { name: "Đóng" }).click(),
  );
  await page.goto("/giaovien");
  await page
    .getByRole("textbox", { name: "Email" })
    .fill(ids.email("two-devices"));
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Đăng nhập", exact: true }),
  ).toHaveCount(0);
}

async function check(page: Page, name: string) {
  const report = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(
    report.violations
      .filter((v) => v.impact === "serious" || v.impact === "critical")
      .map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.html) })),
  ).toEqual([]);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true);
  if (shots)
    await page.screenshot({ path: `${shots}/${name}.png`, fullPage: true });
}

test.beforeEach(async () => {
  const teacher = await activeTeacher(suffix, "two-devices", password);
  classId = (
    await m03Class(owner, {
      workspaceId: teacher.workspaceId,
      teacherId: teacher.userId,
      tag: suffix,
    })
  ).id;
  members.length = 0;
  for (const name of ["an", "binh"]) {
    const person = await m03Student(owner, {
      workspaceId: teacher.workspaceId,
      suffix: `${suffix}${name}`,
      name,
      code: `HV${name}${suffix}`,
    });
    members.push(
      (
        await m03Membership(owner, {
          workspaceId: teacher.workspaceId,
          classId,
          studentId: person.student.id,
          joinedAt: new Date("2026-01-01T00:00:00Z"),
        })
      ).id,
    );
  }
  lessonId = (
    await m03Lesson(owner, {
      workspaceId: teacher.workspaceId,
      classId,
      teacherId: teacher.userId,
      startsAt: new Date(Date.now() - 3_600_000),
    })
  ).id;
});
test.afterEach(() => cleanupFixtures(suffix));
test.afterAll(() => owner.$disconnect());

/** Chấm một học viên ở màn một buổi; chờ lượt tự lưu nháp trả lời. */
async function mark(page: Page, index: number, label: RegExp) {
  const saved = page.waitForResponse(
    (response) =>
      response.url().includes(`/lessons/${lessonId}/attendance/draft`) &&
      response.request().method() === "PUT",
  );
  const option = page
    .getByRole("radiogroup")
    .nth(index)
    .getByRole("radio", { name: label });
  await expect(async () => {
    await option.click();
    await expect(option).toBeChecked({ timeout: 1_000 });
  }).toPass();
  return (await saved).status();
}

test("điểm danh cùng một buổi trên hai thiết bị", async ({
  page,
  browser,
}, info) => {
  test.setTimeout(120_000);
  const other = await (
    await browser.newContext({
      baseURL: info.project.use.baseURL,
      viewport: page.viewportSize(),
      colorScheme: "dark",
    })
  ).newPage();
  const url = `/giaovien/lop-hoc/${classId}?tab=diem-danh&buoi=${lessonId}`;
  for (const device of [page, other]) {
    await signIn(device);
    await device.goto(url);
    await expect(device.getByRole("radiogroup").first()).toBeVisible();
  }

  expect(await mark(page, 0, /muộn/i)).toBe(200);
  // Máy kia chưa thấy nháp vừa rồi, chấm khác cho cùng học viên.
  expect(await mark(other, 0, /không phép/i)).toBe(409);
  const draftConflict = other.getByRole("alert").filter({
    has: other.getByRole("button", { name: "Dùng lựa chọn của tôi" }),
  });
  await expect(draftConflict).toBeVisible();
  expect(
    (await owner.attendanceDraft.findUniqueOrThrow({ where: { lessonId } }))
      .payload,
  ).toMatchObject({ [members[0]!]: { status: "LATE" } });
  await check(other, `${info.project.name}-diem-danh-nhap`);
  await draftConflict
    .getByRole("button", { name: "Dùng lựa chọn của tôi" })
    .click();
  await expect(draftConflict).toBeHidden();
  expect(await mark(other, 1, /muộn/i)).toBe(200);
  await other.getByRole("button", { name: "Lưu điểm danh" }).click();
  await expect(other.getByText("Đã lưu, chưa có thay đổi mới")).toBeVisible();

  // Máy đầu chấm khác cho học viên thứ hai trên bản cũ: buổi đã lưu ở nơi
  // khác, dấu vẫn còn và hiện cạnh kết quả đã lưu.
  await mark(page, 1, /có phép/i);
  const savedConflict = page.getByRole("alert").filter({
    has: page.getByRole("button", { name: "Dùng bản đã lưu" }),
  });
  await expect(savedConflict).toBeVisible();
  await check(page, `${info.project.name}-diem-danh-da-luu`);
  // Tải lại trang: lựa chọn chưa lưu không mất.
  await page.reload();
  await expect(savedConflict).toBeVisible();
  await savedConflict
    .getByRole("button", { name: "Dùng lựa chọn của tôi" })
    .click();
  await expect(savedConflict).toBeHidden();
  // Kết quả đã lưu chưa bị đổi; lựa chọn của tôi thành nháp chờ bấm lưu.
  await expect
    .poll(
      async () =>
        (await owner.attendanceDraft.findUnique({ where: { lessonId } }))
          ?.payload,
    )
    .toMatchObject({ [members[1]!]: { status: "EXCUSED_ABSENCE" } });
  expect(
    (
      await owner.attendance.findFirstOrThrow({
        where: { roster: { lessonId, membershipId: members[1] } },
      })
    ).status,
  ).toBe("LATE");
  await other.context().close();
});

test("cài đặt lớp bị sửa ở nơi khác: chọn từng mục rồi mới lưu", async ({
  page,
}, info) => {
  test.setTimeout(120_000);
  await owner.classroom.update({
    where: { id: classId },
    data: { expectedStart: new Date("2026-12-01T00:00:00Z") },
  });
  await signIn(page);
  await page.goto(`/giaovien/lop-hoc/${classId}?tab=cai-dat`);
  const name = page.getByRole("textbox", { name: "Tên lớp" });
  const description = page.getByRole("textbox", { name: "Mô tả" });
  await name.fill("Tên tôi đang sửa");
  await description.fill("Mô tả tôi đang viết");
  await owner.classroom.update({
    where: { id: classId },
    data: { name: "Tên đổi ở máy khác", version: { increment: 1 } },
  });
  // Tải lại trình duyệt giữa chừng: bản đang soạn còn nguyên, xung đột hiện ra.
  page.on("dialog", (dialog) => void dialog.accept());
  await page.reload();
  const panel = page.locator("#class-settings-conflicts");
  await expect(panel).toBeVisible();
  await expect(panel.getByRole("group")).toHaveCount(1);
  await expect(panel.getByText("Tên đổi ở máy khác")).toBeVisible();
  await expect(panel.getByText("Tên tôi đang sửa")).toBeVisible();
  await expect(description).toHaveValue("Mô tả tôi đang viết");
  await check(page, `${info.project.name}-cai-dat`);

  const save = page.getByRole("button", { name: "Lưu thay đổi" });
  await save.click();
  await expect(panel).toBeFocused();
  const stored = () =>
    owner.classroom.findUniqueOrThrow({
      where: { id: classId },
      select: { name: true, description: true },
    });
  expect((await stored()).name).toBe("Tên đổi ở máy khác");

  await panel.getByRole("radio", { name: /Hiện đang lưu/ }).check();
  await expect(name).toHaveValue("Tên đổi ở máy khác");
  await save.click();
  await expect(panel).toBeHidden();
  await expect.poll(stored).toEqual({
    name: "Tên đổi ở máy khác",
    description: "Mô tả tôi đang viết",
  });
});
