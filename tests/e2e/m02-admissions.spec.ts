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
 * (Mailpit, do worker gửi) → giáo viên duyệt và mời → người nhận tạo tài khoản
 * Student → đăng nhập nhận lời → lớp xuất hiện ở "Lớp của tôi" và chuông
 * thông báo của giáo viên có thông báo. Lớp tạo thẳng bằng fixture (luồng tạo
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

test("guest applies, verifies, gets invited, creates a Student account and joins", async ({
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

  // 3. Giáo viên duyệt và gửi lời mời.
  const teacherPage = await browser.newPage();
  await teacherPage.goto("/giaovien");
  await teacherPage.getByRole("textbox", { name: "Email" }).fill(teacher.email);
  await teacherPage.locator('input[name="password"]').fill(password);
  await teacherPage
    .getByRole("button", { name: "Đăng nhập", exact: true })
    .click();
  // Chờ đăng nhập xong (trang đăng nhập cũng ở /giaovien).
  await expect(
    teacherPage.getByRole("button", { name: "Đăng nhập", exact: true }),
  ).toHaveCount(0);
  await teacherPage.goto("/giaovien/tuyen-sinh?tab=applications");
  await teacherPage
    .getByRole("link", { name: `Người học ${suffix}` })
    .first()
    .click();
  await teacherPage
    .getByRole("button", { name: "Duyệt và gửi lời mời" })
    .click();
  await teacherPage
    .getByRole("dialog")
    .getByRole("button", { name: "Gửi lời mời" })
    .click();
  await expect(
    teacherPage
      .locator("[data-sonner-toast]")
      .filter({ hasText: "Đã gửi lời mời." }),
  ).toBeVisible();

  // 3b. Mời trực tiếp: mỗi người một dòng Email + Họ tên, tên hiện trong danh sách.
  await teacherPage.goto("/giaovien/tuyen-sinh?tab=invitations");
  await teacherPage.getByRole("button", { name: "Thêm học viên" }).click();
  const invite = teacherPage.getByRole("dialog");
  await invite
    .getByRole("textbox", { name: "Email người thứ 1" })
    .fill(ids.email("invitee-a"));
  await invite
    .getByRole("textbox", { name: "Họ tên người thứ 1" })
    .fill(`Trần Bình ${suffix}`);
  await invite.getByRole("button", { name: "Thêm người" }).click();
  await invite
    .getByRole("textbox", { name: "Email người thứ 2" })
    .fill(ids.email("invitee-b"));
  await expect(invite.getByText("2/20 người")).toBeVisible();
  await invite.getByRole("button", { name: "Gửi 2 lời mời" }).click();
  await expect(teacherPage.getByRole("dialog")).toHaveCount(0);
  await teacherPage.reload();
  await expect(teacherPage.getByText(`Trần Bình ${suffix}`)).toBeVisible();

  // 4. Người nhận mở lời mời, tạo tài khoản là vào lớp luôn (không còn bước
  // đăng nhập rồi xác nhận học phí).
  const student = await browser.newPage();
  await student.goto(await mailLink(applicant, "/loi-moi"));
  await student.getByLabel("Họ và tên").fill(`Người học ${suffix}`);
  await student
    .getByLabel("Số điện thoại")
    .fill(`094${String(Date.now()).slice(-7)}`);
  await student.locator('input[name="password"]').fill(studentPassword);
  await student
    .getByRole("button", { name: "Tạo tài khoản và vào lớp" })
    .click();
  await expect(student).toHaveURL(/\/hocvien\/lop-hoc/, { timeout: 15_000 });

  // 6. Lớp xuất hiện ở "Lớp của tôi" (kể cả khung mobile).
  await student.goto("/hocvien/lop-hoc");
  await expect(student.getByText(className).first()).toBeVisible();
  await expect(student.getByText(/HV\d{3,}/).first()).toBeVisible();
  await student.setViewportSize({ width: 390, height: 844 });
  await student.reload();
  await expect(student.getByText(className).first()).toBeVisible();
  expect(
    await student.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1,
    ),
  ).toBe(true);

  // 7. Chuông thông báo của giáo viên: worker ghi thông báo "đã nhận lời";
  // mở thông báo dẫn tới trang lời mời sau khi kiểm tra lại quyền.
  await expect
    .poll(
      async () => {
        const response = await teacherPage.request.get(
          "/api/m02/notifications",
        );
        const body = (await response.json()) as {
          data?: { items: { kind: string }[] };
        };
        return (body.data?.items ?? []).map((item) => item.kind);
      },
      { timeout: 45_000, intervals: [2000] },
    )
    .toContain("invitation_accepted");
  await teacherPage.reload();
  const bell = teacherPage.getByRole("button", { name: /^Thông báo/ });
  await expect(bell).toHaveAttribute("aria-label", /chưa đọc/);
  await bell.click();
  await teacherPage
    .getByRole("menuitem", {
      name: new RegExp(`đã nhận lời mời vào lớp ${className}`),
    })
    .click();
  await expect(teacherPage).toHaveURL(
    /\/giaovien\/tuyen-sinh\?tab=invitations/,
  );

  // 8. Giáo viên thêm thẳng học viên đã có vào lớp thứ hai từ tab Học viên.
  await teacherPage.goto(`/giaovien/lop-hoc/${secondClassId}?tab=hoc-vien`);
  await teacherPage.getByRole("button", { name: "Thêm học viên" }).click();
  const add = teacherPage.getByRole("dialog");
  await add
    .getByRole("checkbox", { name: new RegExp(`Người học ${suffix}`) })
    .check();
  await add.getByRole("button", { name: "Thêm 1 học viên vào lớp" }).click();
  await expect(
    teacherPage
      .locator("[data-sonner-toast]")
      .filter({ hasText: "Đã thêm vào lớp." }),
  ).toBeVisible();
  await expect(
    teacherPage.getByRole("cell", { name: `Người học ${suffix}` }),
  ).toBeVisible();
  await student.reload();
  await expect(student.getByText(secondClassName).first()).toBeVisible();
});
