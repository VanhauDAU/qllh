import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { defaultAdmissionFormConfig } from "@qllh/domain";
import { publishFormVersion, updateAdmissionSettings } from "@qllh/services";
import {
  activeTeacher,
  cleanupFixtures,
  fixtureIds,
  owner,
  resetLoopbackSignInLimit,
} from "../support/m01-fixtures";

/*
 * E2E tuyển sinh M02 (thiết kế 15.3): khách gửi đơn → xác minh qua email
 * (Mailpit, do worker gửi) → giáo viên duyệt và cấp tài khoản Student → học viên
 * đổi mật khẩu lần đầu → lớp xuất hiện ở "Lớp của tôi". Lớp tạo bằng fixture (luồng tạo
 * lớp qua UI thuộc m02-classrooms.spec.ts). Cần worker đang chạy (CI và
 * docker compose local đều có).
 */
const suffix = randomUUID().slice(0, 8);
const ids = fixtureIds(suffix);
const password = `Song-hong-${suffix}-Bay!`;
const studentPassword = `Hoc-vien-${suffix}-Moon!`;
const mailpit = process.env.MAILPIT_URL ?? "http://localhost:8025";
let teacher: { userId: string; workspaceId: string; email: string };
let slug = "";
let classCode = "";
let className = "";
let secondClassId = "";
const secondClassName = `Lớp nối tiếp ${suffix}`;

type MailpitList = { messages: { ID: string }[] };

/** Đường dẫn (path + query) của link một lần mới nhất gửi tới `to`. */
async function mailLink(to: string, path: string) {
  let found = "";
  await expect
    .poll(
      async () => {
        const list = (await (
          await fetch(
            `${mailpit}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`,
          )
        ).json()) as MailpitList;
        // Mailpit trả thư mới nhất trước.
        for (const message of list.messages ?? []) {
          const full = (await (
            await fetch(`${mailpit}/api/v1/message/${message.ID}`)
          ).json()) as { Text?: string };
          const match = full.Text?.match(/https?:\/\/\S+/g)?.find((href) =>
            new URL(href).pathname.endsWith(path),
          );
          if (match) {
            const url = new URL(match);
            // Link mang host của worker; test mở trên server E2E.
            found = `${url.pathname}${url.search}`;
            return true;
          }
        }
        return false;
      },
      { timeout: 90_000, intervals: [1000] },
    )
    .toBe(true);
  return found;
}

async function deleteMail(addresses: string[]) {
  for (const to of addresses) {
    const list = (await (
      await fetch(
        `${mailpit}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`,
      )
    )
      .json()
      .catch(() => ({ messages: [] }))) as MailpitList;
    const IDs = (list.messages ?? []).map((message) => message.ID);
    if (IDs.length)
      await fetch(`${mailpit}/api/v1/messages`, {
        method: "DELETE",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ IDs }),
      }).catch(() => undefined);
  }
}

test.beforeAll(async () => {
  await resetLoopbackSignInLimit();
  const created = await activeTeacher(suffix, "admissions", password);
  teacher = {
    userId: created.userId,
    workspaceId: created.workspaceId,
    email: created.email,
  };
  slug = `e2e-admissions-${suffix}`;
  const n = String(Date.now()).slice(-3);
  const course = await owner.course.create({
    data: {
      workspaceId: teacher.workspaceId,
      code: `KH${n}`,
      name: `Khóa tuyển sinh ${suffix}`,
      normalizedName: `khóa tuyển sinh ${suffix}`,
      searchText: `khoa tuyen sinh ${suffix}`,
      createdById: teacher.userId,
    },
  });
  className = `Lớp tuyển sinh ${suffix}`;
  classCode = `L${n}`;
  const classroom = await owner.classroom.create({
    data: {
      workspaceId: teacher.workspaceId,
      courseId: course.id,
      code: classCode,
      name: className,
      normalizedName: className.toLowerCase(),
      searchText: `lop tuyen sinh ${suffix}`,
      capacity: 5,
      mode: "ONLINE",
      timezone: "Asia/Ho_Chi_Minh",
      status: "ACTIVE",
      baseFee: 1_200_000n,
      createdById: teacher.userId,
    },
  });
  // Lớp thứ hai để giáo viên thêm thẳng học viên đã có (không cần nhận lời).
  const second = await owner.classroom.create({
    data: {
      workspaceId: teacher.workspaceId,
      courseId: course.id,
      code: `L9${n}`,
      name: secondClassName,
      normalizedName: secondClassName.toLowerCase(),
      searchText: `lop noi tiep ${suffix}`,
      capacity: 5,
      mode: "ONLINE",
      timezone: "Asia/Ho_Chi_Minh",
      status: "ACTIVE",
      baseFee: 1_000_000n,
      createdById: teacher.userId,
    },
  });
  secondClassId = second.id;
  await owner.workspaceUsage.update({
    where: { workspaceId: teacher.workspaceId },
    data: { classCount: { increment: 2 }, courseCount: { increment: 1 } },
  });
  await updateAdmissionSettings(
    { id: teacher.userId, role: "TEACHER", requestId: ids.requestId },
    classroom.id,
    {
      admissionStatus: "OPEN",
      opensAt: null,
      closesAt: null,
      publicEnabled: true,
      seatDisplay: "EXACT",
      showFee: true,
      expectedVersion: classroom.version,
    },
  );
  await publishFormVersion(
    { id: teacher.userId, role: "TEACHER", requestId: ids.requestId },
    classroom.id,
    {
      config: {
        ...defaultAdmissionFormConfig,
        teacherNote: "Liên hệ thêm qua Zalo 0900 000 000",
      },
    },
  );
});

test.afterAll(async () => {
  await deleteMail([
    ids.email("applicant"),
    ids.email("invitee-a"),
    ids.email("invitee-b"),
  ]);
  await cleanupFixtures(suffix);
  await owner.$disconnect();
});

test("application form without JavaScript keeps personal data out of the URL", async ({
  browser,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  const urls: string[] = [];
  page.on("request", (request) => urls.push(request.url()));
  const path = `/${slug}/lop/${classCode}`;
  await page.goto(path);
  await page.locator('input[name="name"]').fill("Người thử gửi sớm");
  await page.locator('input[name="email"]').fill("gui-som@example.invalid");
  await page.locator('input[name="phoneE164"]').fill("0931234567");
  const submit = page.getByRole("button", { name: "Gửi đơn đăng ký" });
  await expect(submit).toBeDisabled();
  await expect(submit).toHaveCSS("opacity", "1");

  // Kể cả khi nút không bị khóa: trình duyệt gửi POST, trang vẫn bình thường.
  await submit.evaluate((button: HTMLButtonElement) => {
    button.form!.noValidate = true;
    button.disabled = false;
  });
  const [response] = await Promise.all([
    page.waitForResponse((item) => item.request().method() === "POST"),
    submit.click(),
  ]);
  expect(response.status()).toBe(200);
  await expect(page.getByRole("heading", { name: className })).toBeVisible();
  for (const url of [...urls, page.url()]) {
    const query = new URL(url).searchParams;
    for (const key of ["name", "email", "phoneE164"])
      expect(query.has(key), url).toBe(false);
  }
  expect(new URL(page.url()).pathname).toBe(path);
  await context.close();
});

test("guest applies, verifies, teacher approves and student changes temporary password", async ({
  browser,
}) => {
  // Luồng dài nhiều vai: chạy một lần trên desktop; phần học viên kiểm tra
  // thêm khung mobile ở cuối.
  test.skip(
    test.info().project.name !== "desktop",
    "Luồng nhiều vai chạy một lần; cổng học viên kiểm tra mobile bên dưới",
  );
  test.setTimeout(180_000);
  const applicant = ids.email("applicant");

  // 1. Khách gửi đơn trên trang công khai.
  const guest = await browser.newPage();
  await guest.goto(`/${slug}/lop/${classCode}`);
  await expect(guest.getByRole("heading", { name: className })).toBeVisible();
  // Lời nhắn của giáo viên hiện ở đầu form đăng ký.
  await expect(
    guest
      .getByRole("complementary", { name: "Lời nhắn của giáo viên" })
      .getByText("Liên hệ thêm qua Zalo 0900 000 000"),
  ).toBeVisible();
  await guest.getByLabel("Họ và tên").fill(`Người học ${suffix}`);
  await guest.getByLabel("Email").fill(applicant);
  await guest
    .getByLabel("Số điện thoại")
    .fill(`093 ${String(Date.now()).slice(-7)}`);
  await guest
    .getByLabel(
      "Tôi đồng ý điều khoản tuyển sinh và chính sách quyền riêng tư.",
    )
    .check();
  await guest.getByRole("button", { name: "Gửi đơn đăng ký" }).click();
  await expect(
    guest.getByText("Hãy kiểm tra email để xác minh đơn đăng ký."),
  ).toBeVisible();

  // 2. Xác minh bằng link trong email (Mailpit).
  await guest.goto(await mailLink(applicant, "/don-dang-ky/xac-minh"));
  await expect(guest.getByText(/DK\d{3,}/).first()).toBeVisible({
    timeout: 15_000,
  });
  await guest.close();

  // 3. Theo ADR 0009, duyệt đơn tạo tài khoản tạm và ghi danh ngay.
  const teacherPage = await browser.newPage();
  await teacherPage.goto("/giaovien");
  await teacherPage.getByRole("textbox", { name: "Email" }).fill(teacher.email);
  await teacherPage.locator('input[name="password"]').fill(password);
  await teacherPage
    .getByRole("button", { name: "Đăng nhập", exact: true })
    .click();
  await expect(
    teacherPage.getByRole("button", { name: "Đăng nhập", exact: true }),
  ).toHaveCount(0);
  await teacherPage.goto("/giaovien/tuyen-sinh?tab=applications");
  await teacherPage
    .getByRole("link", { name: `Người học ${suffix}` })
    .first()
    .click();
  await teacherPage
    .getByRole("button", { name: "Duyệt và thêm vào lớp" })
    .click();
  await teacherPage
    .getByRole("dialog")
    .getByRole("button", { name: "Duyệt và thêm vào lớp" })
    .click();
  const resultDialog = teacherPage.getByRole("dialog");
  await expect(resultDialog.getByText(applicant)).toBeVisible();
  const temporaryPassword = (
    await resultDialog.locator(".font-mono").first().textContent()
  )?.trim();
  expect(temporaryPassword).toMatch(/^[A-Za-z0-9-]{12,}$/);
  await expect
    .poll(() =>
      owner.membership.count({
        where: {
          classroom: { name: className },
          student: { user: { email: applicant } },
        },
      }),
    )
    .toBeGreaterThanOrEqual(1);

  // 4. Học viên đăng nhập bằng mật khẩu tạm, đổi mật khẩu lần đầu và thấy lớp.
  const student = await browser.newPage();
  await student.goto("/hocvien");
  await student.getByRole("textbox", { name: "Email" }).fill(applicant);
  await student.locator('input[name="password"]').fill(temporaryPassword!);
  await student.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(student).toHaveURL(/\/hocvien\/bat-dau/, { timeout: 15_000 });
  await student.locator('input[name="newPassword"]').fill(studentPassword);
  await student.locator('input[name="confirmPassword"]').fill(studentPassword);
  await student
    .locator('input[name="phone"]')
    .fill(`+849${Date.now().toString().slice(-8)}`);
  await student
    .getByRole("button", { name: "Lưu mật khẩu và vào lớp" })
    .click();
  await expect(student).toHaveURL(/\/hocvien\/lop-hoc/, { timeout: 15_000 });
  await expect(student.getByText(className).first()).toBeVisible();
  await student.setViewportSize({ width: 390, height: 844 });
  await student.reload();
  await expect(student.getByText(className).first()).toBeVisible();
  expect(
    await student.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1,
    ),
  ).toBe(true);

  // 8. Giáo viên thêm thẳng học viên đã có vào lớp thứ hai từ tab Học viên.
  await teacherPage.goto(`/giaovien/lop-hoc/${secondClassId}?tab=hoc-vien`);
  await teacherPage.getByRole("button", { name: "Thêm học viên" }).click();
  const add = teacherPage.getByRole("dialog");
  // Hộp mặc định "Tạo tài khoản" (ADR 0009): chọn "Học viên đã có" trước.
  await add.getByRole("radio", { name: /Học viên đã có/ }).click();
  await expect(
    add.getByRole("radio", { name: /Học viên đã có/ }),
  ).toHaveAttribute("aria-checked", "true");
  await add
    .getByRole("checkbox", { name: new RegExp(`Người học ${suffix}`) })
    .check();
  await add.getByRole("button", { name: "Thêm 1 học viên vào lớp" }).click();
  // Mọi cách thêm đều kết thúc ở hộp kết quả: mỗi người một dòng trạng thái.
  const added = teacherPage.getByRole("dialog", {
    name: "Kết quả thêm học viên",
  });
  await expect(
    added.getByRole("listitem").filter({ hasText: `Người học ${suffix}` }),
  ).toContainText("Đã thêm vào lớp");
  await added.getByRole("button", { name: "Xong" }).click();
  await expect(added).toBeHidden();
  await expect(
    teacherPage.getByRole("cell", { name: `Người học ${suffix}` }),
  ).toBeVisible();
  // Không tạo trùng User/Student; có Membership ở cả hai lớp.
  expect(await owner.user.count({ where: { email: applicant } })).toBe(1);
  expect(
    await owner.workspaceStudent.count({
      where: { user: { email: applicant } },
    }),
  ).toBe(1);
  expect(
    await owner.membership.count({
      where: {
        classId: secondClassId,
        student: { user: { email: applicant } },
      },
    }),
  ).toBe(1);
  await student.reload();
  await expect(student.getByText(secondClassName).first()).toBeVisible();
  // Lớp cũ vẫn còn.
  await expect(student.getByText(className).first()).toBeVisible();
});
