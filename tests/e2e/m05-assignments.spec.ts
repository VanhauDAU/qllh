import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { activateStudent } from "@qllh/backend/m02";
import {
  createAssignment,
  getAssignmentEditor,
  hashToken,
  issueClassInvitations,
  m02TokenLink,
  publishAssignment,
  saveAssignmentDraft,
  runM05ScheduledPublish,
  scheduleAssignment,
} from "@qllh/services";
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
import { cleanupM04, m04Document, m04Root } from "../support/m04-fixtures";
import {
  cleanupM05,
  m05Assignment,
  m05Attempt,
  m05Grade,
  m05Revision,
} from "../support/m05-fixtures";

/*
 * E2E M05-02: giáo viên tạo, soạn (tự lưu), công bố, đổi hạn, sửa đề, đóng, thu
 * hồi; bài tập của buổi trong tab Chương trình (giáo viên và học viên). Kiểm
 * a11y, tràn ngang ở 375/768/1280 px, Việt/Trung, Sáng/Tối; ảnh ở
 * tests/e2e/screenshots/m05-assignments.
 */
const suffix = randomUUID().slice(0, 8);
const ids = fixtureIds(suffix);
const teacherPassword = `Baitap-${suffix}-A!`;
const studentPassword = `Hocvien-${suffix}-B!`;
const studentEmail = ids.email("assignment-student");
const root = "tests/e2e/screenshots/m05-assignments";
const DAY = 24 * 3_600_000;
const STUDENTS = ["an", "binh", "chi", "dung", "giang", "ha", "khanh", "linh"];
let teacher: { userId: string; workspaceId: string };
let classId = "";
let className = "";
let lessonId = "";
let lessonCode = "";
let studentMembershipId = "";
let documentName = "";
let documentVersionId = "";
/** Bài đang mở có đủ tình huống: nộp, nộp muộn, đã trả, chưa nộp. */
let busyId = "";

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

/** Đúng một ô "Loại bài" dùng được, gắn nhãn đúng và trang không trùng ID. */
async function oneKindField(page: Page) {
  const field = page.getByRole("combobox", { name: /^(Loại bài|作业类型)$/ });
  await expect(field).toHaveCount(1);
  await expect(field).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(() => {
        const ids = [...document.querySelectorAll("[id]")].map((el) => el.id);
        return ids.filter((id, index) => ids.indexOf(id) !== index);
      }),
    )
    .toEqual([]);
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
  teacher = await activeTeacher(suffix, "assignment-ui", teacherPassword);
  const base = { workspaceId: teacher.workspaceId, teacherId: teacher.userId };
  const klass = await m03Class(owner, { ...base, tag: suffix });
  classId = klass.id;
  className = klass.name;
  const lesson = await m03Lesson(owner, {
    ...base,
    classId,
    startsAt: new Date(Date.now() + 2 * DAY),
  });
  lessonId = lesson.id;
  lessonCode = lesson.code;
  await m04Root(owner, teacher.workspaceId, teacher.userId);
  documentName = `Phiếu từ vựng ${suffix}`;
  const document = await m04Document(owner, { ...base, name: documentName });

  documentVersionId = document.version.id;

  const actor = {
    id: teacher.userId,
    role: "TEACHER" as const,
    requestId: ids.requestId,
  };
  await issueClassInvitations(actor, classId, {
    recipients: [{ email: studentEmail, name: "Minh Anh" }],
  });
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
  await activateStudent(
    {
      token,
      name: "Minh Anh",
      phoneE164: `+847${Date.now().toString().slice(-8)}`,
      password: studentPassword,
      locale: "vi",
      timezone: "Asia/Ho_Chi_Minh",
    },
    new Headers(),
  );
  studentMembershipId = (
    await owner.membership.findFirstOrThrow({
      where: { classId, student: { user: { email: studentEmail } } },
    })
  ).id;
  const memberships = [studentMembershipId];
  for (const [index, name] of STUDENTS.entries()) {
    const { student } = await m03Student(owner, {
      workspaceId: teacher.workspaceId,
      suffix,
      name,
      code: `HV-${suffix}-${index}`,
    });
    const membership = await m03Membership(owner, {
      workspaceId: teacher.workspaceId,
      classId,
      studentId: student.id,
      joinedAt: new Date(Date.now() - 30 * DAY),
    });
    memberships.push(membership.id);
  }

  const busy = await m05Assignment(owner, {
    ...base,
    classId,
    lessonId,
    title: "Viết thư giới thiệu bản thân cho bạn mới",
    body: "Viết 120–150 chữ, gồm:\n1. Tên, tuổi, quê quán\n2. Sở thích\n3. Vì sao học tiếng Trung",
    dueAt: new Date(Date.now() + 20 * 3_600_000),
    allowLate: true,
    membershipIds: memberships,
    versionIds: [document.version.id],
  });
  busyId = busy.assignment.id;
  for (const [index, target] of busy.targets.entries()) {
    if (index > 5) continue;
    const attempt = await m05Attempt(owner, {
      targetId: target.id,
      late: index === 3,
      text: "Chào bạn, mình tên là…",
    });
    if (index < 2)
      await m05Grade(owner, {
        attemptId: attempt.id,
        teacherId: teacher.userId,
        score: 8 + index,
      });
  }
  await m05Revision(owner, {
    assignmentId: busyId,
    teacherId: teacher.userId,
    title: "Viết thư giới thiệu bản thân cho bạn mới",
    changeKind: "MINOR",
  });
  await m05Assignment(owner, {
    ...base,
    classId,
    title: "Nghe và chép lại hội thoại bài 4",
    status: "CLOSED",
    dueAt: new Date(Date.now() - DAY),
    membershipIds: memberships,
  });
});

test.afterAll(async () => {
  await cleanupM05(owner, [teacher.workspaceId]);
  await cleanupM04(owner, [teacher.workspaceId]);
  await cleanupFixtures(suffix);
  await owner.$disconnect();
});

const VIEWPORTS = [
  { name: "375", width: 375, height: 812 },
  { name: "768", width: 768, height: 1024 },
  { name: "1280", width: 1280, height: 860 },
];
const LOOKS = [
  ["vi", "light"],
  ["zh-CN", "dark"],
] as const;

async function look(page: Page, baseURL: string, index: 0 | 1) {
  const [locale, theme] = LOOKS[index];
  await page.context().addCookies([
    { name: "locale", value: locale, url: baseURL },
    { name: "theme", value: theme, url: baseURL },
  ]);
  await page.emulateMedia({ colorScheme: theme });
  return `${locale}-${theme}`;
}

const saved = (page: Page) =>
  expect(page.getByRole("status").getByText("Đã lưu").first()).toBeVisible({
    timeout: 15_000,
  });

test("tạo, soạn tự lưu, công bố, đổi hạn, sửa đề, đóng và thu hồi", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "desktop", "một lần là đủ");
  test.setTimeout(180_000);
  await signIn(page, "/giaovien", ids.email("assignment-ui"), teacherPassword);

  await page.goto("/giaovien/bai-tap");
  await page.getByRole("button", { name: "Tạo bài tập" }).first().click();
  const create = page.getByRole("dialog");
  await create.getByRole("combobox", { name: "Lớp" }).selectOption(classId);
  await create.getByRole("button", { name: "Bắt đầu soạn" }).click();
  await expect(page).toHaveURL(/\/soan$/);
  const editorUrl = page.url();

  // Công bố khi còn trống: chỉ ra chỗ thiếu, không mở hộp xác nhận.
  await page.getByRole("button", { name: "Công bố", exact: true }).click();
  const missing = page.getByRole("alert").filter({ hasText: "Cần bổ sung" });
  await expect(missing).toContainText("Nhập tiêu đề bài tập.");
  await expect(missing).toContainText("Thêm nội dung đề");

  const heading = `Từ vựng bài 5 ${suffix}`;
  await page.getByRole("textbox", { name: "Tiêu đề" }).fill(heading);
  await page
    .getByRole("textbox", { name: "Nội dung đề" })
    .fill("Chép mỗi từ 5 lần.\nĐặt câu với 3 từ.");
  await expect(missing).toHaveCount(0);

  await page.getByRole("button", { name: "Chọn từ kho" }).click();
  const picker = page.getByRole("dialog");
  await picker.getByText(documentName).click();
  await picker
    .getByRole("button", { name: /Thêm|Chọn/ })
    .last()
    .click();
  await expect(page.getByText("1/10 tệp")).toBeVisible();

  await page.getByRole("button", { name: "Thêm liên kết" }).click();
  const link = page.getByRole("dialog");
  await link.getByRole("textbox", { name: "Địa chỉ" }).fill("http://sai");
  await link.getByRole("button", { name: "Thêm liên kết" }).click();
  await expect(page.getByText("Liên kết chưa đúng")).toBeVisible();
  await link
    .getByRole("textbox", { name: "Địa chỉ" })
    .fill("example.com/bai-5");
  await link.getByRole("button", { name: "Thêm liên kết" }).click();
  await expect(
    page.getByRole("link", { name: "https://example.com/bai-5" }),
  ).toBeVisible();

  await page.getByRole("button", { name: "3 ngày nữa" }).click();
  await page.getByRole("combobox", { name: "Loại bài" }).selectOption("OTHER");
  await saved(page);

  // Tải lại vẫn còn nguyên mọi thứ.
  await page.reload();
  await expect(page.getByRole("textbox", { name: "Tiêu đề" })).toHaveValue(
    heading,
  );
  await expect(page.getByText(documentName)).toBeVisible();
  await expect(page.getByText("1/10 tệp")).toBeVisible();

  await page.getByRole("button", { name: "Công bố", exact: true }).click();
  const publish = page.getByRole("dialog");
  await expect(publish).toContainText("Cả lớp (9 học viên)");
  await publish.getByRole("button", { name: "Công bố" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(heading);
  await expect(page).not.toHaveURL(/soan/);

  // Đổi hạn.
  await page.getByRole("button", { name: "Đổi hạn nộp" }).click();
  const due = page.getByRole("dialog");
  await due.getByRole("button", { name: "1 tuần nữa" }).click();
  await due.getByRole("button", { name: "Lưu hạn mới" }).click();
  await expect(page.getByText("Lịch sử đổi hạn")).toBeVisible();

  // Sửa đề bài đã giao: đổi yêu cầu thì phải ghi rõ đã đổi gì.
  await page.goto(editorUrl);
  await page
    .getByRole("textbox", { name: "Nội dung đề" })
    .fill("Chép mỗi từ 10 lần.");
  await saved(page);
  await page.getByRole("button", { name: "Đăng bản sửa" }).click();
  const revise = page.getByRole("dialog");
  await revise.getByRole("radio", { name: /Đổi yêu cầu/ }).check();
  await revise
    .getByRole("textbox", { name: "Đã đổi những gì" })
    .fill("Chép 10 lần thay vì 5.");
  await revise.getByRole("button", { name: "Đăng bản sửa" }).click();
  await expect(page).toHaveURL(/tab=de-bai/);
  await expect(page.getByText("Chép mỗi từ 10 lần.")).toBeVisible();
  await page.getByRole("button", { name: "Xem bản này" }).click();
  await expect(
    page.getByRole("dialog").getByText("Chép mỗi từ 5 lần."),
  ).toBeVisible();
  await page.keyboard.press("Escape");

  // Bỏ giao rồi giao lại một học viên.
  await page.getByRole("link", { name: "Bài nộp" }).click();
  await page.getByRole("button", { name: "Thao tác với Học viên an" }).click();
  await page.getByRole("menuitem", { name: /Bỏ giao/ }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /Bỏ giao/ })
    .click();
  await expect(page.getByText("Học viên an")).toHaveCount(0);
  await page.getByRole("button", { name: "Giao thêm học viên" }).click();
  const assign = page.getByRole("dialog");
  await assign.getByRole("checkbox", { name: /Học viên an/ }).check();
  await assign.getByRole("button", { name: "Giao cho 1 học viên" }).click();
  await expect(page.getByText("Học viên an")).toBeVisible();

  // Đóng, mở lại, thu hồi.
  const more = page.getByRole("button", { name: "Thao tác khác" });
  await more.click();
  await page.getByRole("menuitem", { name: "Đóng nhận bài" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Đóng nhận bài" })
    .click();
  await page.getByRole("button", { name: "Mở lại nhận bài" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Mở lại nhận bài" })
    .click();
  await expect(page.getByRole("button", { name: "Đổi hạn nộp" })).toBeVisible();
  await more.click();
  await page.getByRole("menuitem", { name: "Thu hồi bài tập" }).click();
  const withdraw = page.getByRole("dialog");
  await expect(withdraw).toContainText("9 học viên chưa nộp");
  await expect(withdraw).toContainText("Không hoàn tác được");
  await withdraw.getByRole("textbox").fill("Giao nhầm lớp");
  await withdraw.getByRole("button", { name: "Thu hồi bài tập" }).click();
  await expect(page.getByText(/Đã thu hồi lúc/)).toContainText("Giao nhầm lớp");
});

test("bài tập của buổi: tạo, gỡ, gắn lại; học viên thấy bài của mình", async ({
  page,
  browser,
}, info) => {
  test.skip(info.project.name !== "desktop", "một lần là đủ");
  test.setTimeout(180_000);
  const baseURL = info.project.use.baseURL!;
  await signIn(page, "/giaovien", ids.email("assignment-ui"), teacherPassword);
  const program = `/giaovien/lop-hoc/${classId}?tab=chuong-trinh&buoi=${lessonId}`;
  await page.goto(program);
  const section = page.getByRole("region", { name: /Bài tập/ });
  await expect(section.getByText(/Viết thư giới thiệu/)).toBeVisible();
  await expect(section.getByText("6/9 đã nộp")).toBeVisible();

  await section
    .getByRole("button", { name: /Gỡ "Viết thư giới thiệu/ })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Gỡ khỏi buổi" })
    .click();
  await expect(section.getByText("Buổi này chưa có bài tập.")).toBeVisible();
  await section.getByRole("button", { name: "Thêm bài tập" }).click();
  await page.getByRole("menuitem", { name: "Gắn bài có sẵn" }).click();
  const attach = page.getByRole("dialog");
  await expect(attach).toContainText(lessonCode);
  await attach.getByRole("checkbox", { name: /Viết thư giới thiệu/ }).check();
  await attach.getByRole("button", { name: "Gắn 1 bài" }).click();
  await expect(section.getByText(/Viết thư giới thiệu/)).toBeVisible();

  // Trang giảng dạy của buổi (Lịch dạy mở trang này) có cùng mục Bài tập.
  await page.goto(`/giaovien/buoi-hoc/${lessonId}`);
  await expect(
    page.getByRole("region", { name: /Bài tập/ }).getByText("6/9 đã nộp"),
  ).toBeVisible();

  // Gia hạn riêng và yêu cầu nộp lại ngay từ danh sách học viên.
  await page.goto(`/giaovien/bai-tap/${busyId}?tab=bai-nop`);
  const row = page.getByRole("listitem").filter({ hasText: "Học viên linh" });
  await row.getByRole("button", { name: /Thao tác với/ }).click();
  await page.getByRole("menuitem", { name: "Gia hạn" }).click();
  const extend = page.getByRole("dialog");
  await extend.locator('input[name="dueAt"]').fill("2027-06-30T21:00");
  await extend.getByRole("button", { name: "Gia hạn" }).click();
  await expect(row).toContainText("21:00 30 thg 6, 2027");
  const submitted = page
    .getByRole("listitem")
    .filter({ hasText: "Học viên chi" });
  await submitted.getByRole("button", { name: /Thao tác với/ }).click();
  await page.getByRole("menuitem", { name: "Yêu cầu nộp lại" }).click();
  const again = page.getByRole("dialog");
  await again.locator('textarea[name="reason"]').fill("Viết lại phần 2");
  await again.getByRole("button", { name: "Yêu cầu nộp lại" }).click();
  await expect(submitted).toContainText("nộp lại");
  // Chờ nộp lại tính là chưa nộp, ở cả số tổng lẫn bộ lọc.
  await expect(page.getByText("5/9 đã nộp")).toBeVisible();
  await expect(page.getByRole("link", { name: /^Đã nộp\s*5$/ })).toBeVisible();

  const context = await browser.newContext();
  const student = await context.newPage();
  await signIn(student, "/hocvien", studentEmail, studentPassword);
  for (const index of [0, 1] as const) {
    const name = await look(student, baseURL, index);
    for (const viewport of VIEWPORTS) {
      await student.setViewportSize(viewport);
      await student.goto(
        `/hocvien/lop-hoc/${studentMembershipId}?tab=chuong-trinh&buoi=${lessonId}`,
      );
      await expect(student.getByText(/Viết thư giới thiệu/)).toBeVisible();
      await audit(student);
      await student.screenshot({
        path: `${root}/student-lesson-${viewport.name}-${name}.png`,
        fullPage: true,
      });
    }
  }
  // Bấm bài ở Chương trình mở đúng trang làm bài.
  await look(student, baseURL, 0);
  await student.goto(
    `/hocvien/lop-hoc/${studentMembershipId}?tab=chuong-trinh&buoi=${lessonId}`,
  );
  await student.getByRole("link", { name: /Viết thư giới thiệu/ }).click();
  await expect(student).toHaveURL(new RegExp(`/hocvien/bai-tap/${busyId}`));
  await expect(student.getByText(/Viết 120–150 chữ/).first()).toBeVisible();
  await context.close();

  for (const index of [0, 1] as const) {
    const name = await look(page, baseURL, index);
    for (const viewport of VIEWPORTS) {
      await page.setViewportSize(viewport);
      await page.goto(program);
      // "Quay lại <trang trước>" cũng có thể chứa tên bài: chỉ lấy dòng của bài.
      await expect(
        page.getByRole("link", { name: /^Viết thư giới thiệu/ }),
      ).toBeVisible();
      await audit(page);
      await page.screenshot({
        path: `${root}/lesson-${viewport.name}-${name}.png`,
        fullPage: true,
      });
    }
  }
});

test("giao diện 375/768/1280, Việt/Trung, Sáng/Tối", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "tự đổi khung nhìn bên trong");
  test.setTimeout(300_000);
  const baseURL = info.project.use.baseURL!;
  await signIn(page, "/giaovien", ids.email("assignment-ui"), teacherPassword);
  const title = /Viết thư giới thiệu/;
  const screens: Array<[string, string, () => Promise<unknown>]> = [
    [
      "list",
      "/giaovien/bai-tap",
      () => expect(page.getByText(/^[56]\/9 /).first()).toBeVisible(),
    ],
    [
      "class",
      `/giaovien/lop-hoc/${classId}?tab=bai-tap`,
      () => expect(page.getByText(/^[56]\/9 /).first()).toBeVisible(),
    ],
    [
      "overview",
      `/giaovien/bai-tap/${busyId}`,
      () => expect(page.getByRole("heading", { level: 1 })).toHaveText(title),
    ],
    [
      "submissions",
      `/giaovien/bai-tap/${busyId}?tab=bai-nop`,
      () => expect(page.getByText("Minh Anh")).toBeVisible(),
    ],
    [
      "content",
      `/giaovien/bai-tap/${busyId}?tab=de-bai`,
      () => expect(page.getByRole("heading", { level: 1 })).toHaveText(title),
    ],
    [
      "settings",
      `/giaovien/bai-tap/${busyId}?tab=cai-dat`,
      () => oneKindField(page),
    ],
    [
      "editor",
      `/giaovien/bai-tap/${busyId}/soan`,
      () => expect(page.locator("textarea").first()).toBeVisible(),
    ],
  ];
  // Thêm một bài nháp để có đủ khung cài đặt của trình soạn.
  const draft = await m05Assignment(owner, {
    workspaceId: teacher.workspaceId,
    teacherId: teacher.userId,
    classId,
    status: "DRAFT",
    title: "Luyện phát âm thanh 3",
    body: "Ghi âm đoạn hội thoại trang 24.",
    scope: "INDIVIDUAL",
    dueAt: new Date(Date.now() + 5 * DAY),
    versionIds: [documentVersionId],
  });
  screens.push([
    "editor-draft",
    `/giaovien/bai-tap/${draft.assignment.id}/soan`,
    () => expect(page.getByRole("checkbox").first()).toBeVisible(),
  ]);
  for (const index of [0, 1] as const) {
    const name = await look(page, baseURL, index);
    for (const viewport of VIEWPORTS) {
      await page.setViewportSize(viewport);
      for (const [screen, url, ready] of screens) {
        await page.goto(url);
        await ready();
        await page.screenshot({
          path: `${root}/${screen}-${viewport.name}-${name}.png`,
          fullPage: true,
        });
        await audit(page);
      }
    }
  }
  expect(className).toBeTruthy();
});

test("hai thiết bị: lỗi tải, xung đột và xóa không làm mất bản nháp đề", async ({
  page,
  browser,
}, info) => {
  test.skip(info.project.name !== "desktop", "một lần là đủ");
  test.setTimeout(180_000);
  const draft = await m05Assignment(owner, {
    workspaceId: teacher.workspaceId,
    teacherId: teacher.userId,
    classId,
    status: "DRAFT",
    title: "Nháp hai thiết bị",
    body: "Bản đầu.",
  });
  const id = draft.assignment.id;
  const url = `/giaovien/bai-tap/${id}/soan`;
  const api = `**/api/m05/assignments/${id}/draft`;
  const email = ids.email("assignment-ui");
  const otherContext = await browser.newContext({
    baseURL: info.project.use.baseURL,
  });
  const other = await otherContext.newPage();
  await signIn(page, "/giaovien", email, teacherPassword);
  await signIn(other, "/giaovien", email, teacherPassword);
  const body = (target: Page) =>
    target.getByRole("textbox", { name: "Nội dung đề" });
  await page.goto(url);
  await other.goto(url);
  await expect(body(page)).toHaveValue("Bản đầu.");

  // TC-A14: tải ngầm lỗi 503 lúc đang soạn — màn soạn và phần chữ còn nguyên.
  const broken = (route: import("@playwright/test").Route) =>
    route.fulfill({ status: 503, json: {} });
  await page.route(api, broken);
  await body(page).fill("Của máy A.");
  await body(other).fill("Của máy B.");
  await saved(other);
  await expect(page.getByText("Chưa tải được bản mới nhất.")).toBeVisible({
    timeout: 20_000,
  });
  await expect(body(page)).toHaveValue("Của máy A.");
  for (const viewport of VIEWPORTS) {
    await page.setViewportSize(viewport);
    await page.screenshot({
      path: `${root}/editor-outage-${viewport.name}.png`,
    });
  }

  // TC-A01: có mạng lại thì hỏi chọn bản; gõ thêm và tải lại vẫn không ghi đè.
  await page.unroute(api, broken);
  await page.getByRole("button", { name: "Thử lưu lại" }).click();
  const conflict = page.getByText("Nội dung vừa được lưu ở nơi khác");
  await expect(conflict).toBeVisible();
  await body(page).fill("Của máy A, gõ thêm.");
  page.on("dialog", (dialog) => void dialog.accept());
  await page.reload();
  await expect(conflict).toBeVisible();
  await expect(body(page)).toHaveValue("Của máy A, gõ thêm.");
  await page.screenshot({ path: `${root}/editor-conflict.png` });
  const current = () =>
    owner.assignmentRevision.findFirstOrThrow({
      where: { assignmentId: id },
      select: { body: true },
    });
  await page.waitForTimeout(3_000);
  expect((await current()).body).toBe("Của máy B.");
  await page.getByRole("button", { name: "Dùng bản đã lưu" }).click();
  await expect(conflict).toHaveCount(0);
  await expect(body(page)).toHaveValue("Của máy B.");

  // TC-A09: máy A chưa thấy bản mới của máy B thì không xóa được.
  await page.route(api, broken);
  await body(other).fill("Bản mới nhất của máy B.");
  await expect
    .poll(async () => (await current()).body)
    .toBe("Bản mới nhất của máy B.");
  const remove = async () => {
    await page.getByRole("button", { name: "Thao tác khác" }).click();
    await page.getByRole("menuitem", { name: "Chuyển vào thùng rác" }).click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Chuyển vào thùng rác" })
      .click();
  };
  await remove();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await owner.assignment.count({ where: { id } })).toBe(1);
  await page.unroute(api, broken);
  // Lệnh xóa bị từ chối đã tự tải lại; lượt đó lỗi thì bấm Thử lại.
  const retry = page.getByRole("button", { name: "Thử lại", exact: true });
  await expect(async () => {
    if (await retry.isVisible()) await retry.click();
    await expect(body(page)).toHaveValue("Bản mới nhất của máy B.", {
      timeout: 1_000,
    });
  }).toPass({ timeout: 20_000 });
  await audit(page);

  // Đã thấy bản mới thì đưa vào thùng rác, rồi xác nhận xóa tại đó.
  await remove();
  await expect(page).toHaveURL(/\/giaovien\/bai-tap$/);
  expect(
    await owner.assignment.count({ where: { id, trashedAt: { not: null } } }),
  ).toBe(1);
  await page.getByRole("link", { name: "Thùng rác", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Thùng rác bài tập" }),
  ).toBeVisible();
  const trashed = page
    .getByRole("listitem")
    .filter({ has: page.getByRole("button", { name: "Xóa vĩnh viễn" }) });
  await audit(page);
  await trashed.getByRole("button", { name: "Xóa vĩnh viễn" }).click();
  const confirmation = page.getByRole("dialog", {
    name: "Xóa vĩnh viễn bài tập này?",
  });
  await expect(confirmation).toBeVisible();
  await confirmation.getByRole("button", { name: "Xóa vĩnh viễn" }).click();
  await expect(page.getByText("Thùng rác bài tập đang trống.")).toBeVisible();
  expect(await owner.assignment.count({ where: { id } })).toBe(0);
  await otherContext.close();
  // Trả lại hai phiên: tài khoản có giới hạn số thiết bị, các ca sau còn đăng nhập.
  await owner.session.deleteMany({ where: { userId: teacher.userId } });
});

test("chuyển và xóa vĩnh viễn bài của lớp đã lưu trữ từ Thùng rác", async ({
  page,
}) => {
  const title = "Bài đã giao để kiểm tra Thùng rác";
  const scope = { workspaceId: teacher.workspaceId, teacherId: teacher.userId };
  const archivedClass = await m03Class(owner, {
    ...scope,
    tag: `trash-${suffix}`,
  });
  const { assignment } = await m05Assignment(owner, {
    ...scope,
    classId: archivedClass.id,
    title,
    status: "CLOSED",
  });
  const now = new Date();
  await owner.classroom.update({
    where: { id: archivedClass.id },
    data: {
      status: "ARCHIVED",
      admissionStatus: "CLOSED",
      completedAt: now,
      archivedAt: now,
    },
  });
  await signIn(page, "/giaovien", ids.email("assignment-ui"), teacherPassword);
  await page.goto(`/giaovien/bai-tap/${assignment.id}`);
  await page.getByRole("button", { name: "Thao tác khác" }).click();
  await page.getByRole("menuitem", { name: "Chuyển vào thùng rác" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Chuyển vào thùng rác" })
    .click();
  await expect(page).toHaveURL(/\/giaovien\/bai-tap$/);
  expect(await owner.assignment.count({ where: { id: assignment.id } })).toBe(
    1,
  );
  await page.getByRole("link", { name: "Thùng rác", exact: true }).click();
  const row = page.getByRole("listitem").filter({ hasText: title });
  await row.getByRole("button", { name: "Xóa vĩnh viễn" }).click();
  const purgeDialog = page.getByRole("dialog", {
    name: "Xóa vĩnh viễn bài tập này?",
  });
  await purgeDialog.getByRole("button", { name: "Xóa vĩnh viễn" }).click();
  await expect(purgeDialog).toHaveCount(0);
  await expect(page.getByText("Thùng rác bài tập đang trống.")).toBeVisible();
  expect(await owner.assignment.count({ where: { id: assignment.id } })).toBe(
    0,
  );
  expect(
    (
      await owner.classroom.findUniqueOrThrow({
        where: { id: archivedClass.id },
      })
    ).status,
  ).toBe("ARCHIVED");
  await owner.session.deleteMany({ where: { userId: teacher.userId } });
});

test("hẹn đăng không thành: hiện ở Việc cần làm và trong trình soạn", async ({
  page,
  baseURL,
}, info) => {
  test.skip(info.project.name !== "desktop", "một lần là đủ");
  test.setTimeout(120_000);
  const title = `Bài hẹn giờ ${suffix}`;
  const { assignment } = await m05Assignment(owner, {
    workspaceId: teacher.workspaceId,
    teacherId: teacher.userId,
    classId,
    status: "DRAFT",
    title,
    dueAt: new Date(Date.now() - DAY),
  });
  await owner.assignment.update({
    where: { id: assignment.id },
    data: {
      publishFailedAt: new Date(Date.now() - 60_000),
      publishFailureReasons: ["DUE_IN_PAST"],
    },
  });
  await signIn(page, "/giaovien", ids.email("assignment-ui"), teacherPassword);
  await page.goto("/giaovien/bai-tap");
  const todos = page.getByRole("region", { name: "Việc cần làm" });
  await expect(todos).toContainText("1 bài hẹn đăng không thành");
  await todos.getByRole("link", { name: title }).click();
  await expect(page).toHaveURL(/\/soan$/);
  const failed = page
    .getByRole("alert")
    .filter({ hasText: "Không công bố được theo lịch hẹn" });
  await expect(failed).toContainText("Hạn nộp đã qua khi tới lượt giao.");
  for (const index of [0, 1] as const) {
    const name = await look(page, baseURL!, index);
    for (const viewport of VIEWPORTS) {
      await page.setViewportSize(viewport);
      await page.goto("/giaovien/bai-tap");
      await expect(
        page.getByRole("region", { name: /Việc cần làm|待办事项/ }),
      ).toBeVisible();
      await audit(page);
      await page.screenshot({
        path: `${root}/publish-failed-list-${viewport.name}-${name}.png`,
      });
      await page.goto(`/giaovien/bai-tap/${assignment.id}/soan`);
      await expect(
        page.getByRole("alert").filter({ hasText: /\S/ }).first(),
      ).toBeVisible();
      await audit(page);
      await page.screenshot({
        path: `${root}/publish-failed-editor-${viewport.name}-${name}.png`,
      });
    }
  }
});

test("hai thiết bị: đã hẹn V1, giữ V2 đã lưu và phần đang gõ lúc worker giao V1", async ({
  page,
  browser,
  baseURL,
}, info) => {
  test.skip(info.project.name !== "desktop", "một lần là đủ");
  test.setTimeout(180_000);
  const fixture = await m05Assignment(owner, {
    workspaceId: teacher.workspaceId,
    teacherId: teacher.userId,
    classId,
    status: "DRAFT",
    title: "Bản đã hẹn V1",
    body: "Đây là đề V1.",
  });
  const id = fixture.assignment.id;
  const actor = {
    id: teacher.userId,
    role: "TEACHER" as const,
    requestId: ids.requestId,
  };
  const email = ids.email("assignment-ui");
  const url = `/giaovien/bai-tap/${id}/soan`;
  const context = await browser.newContext({ baseURL });
  const other = await context.newPage();
  await owner.session.deleteMany({ where: { userId: teacher.userId } });
  try {
    await signIn(page, "/giaovien", email, teacherPassword);
    await signIn(other, "/giaovien", email, teacherPassword);
    const editor = await getAssignmentEditor(actor, id);
    const publishAt = new Date(Date.now() + 9000);
    await scheduleAssignment(actor, id, {
      expectedVersion: editor.version,
      draftToken: editor.draftToken,
      releaseId: null,
      publishAt,
    });
    await page.goto(url);
    await other.goto(url);
    await expect(page.getByText(/Sẽ giao lúc/)).toBeVisible();
    await other
      .getByRole("textbox", { name: "Nội dung đề" })
      .fill("Nội dung V2 đã lưu.");
    await saved(other);
    const body = page.getByRole("textbox", { name: "Nội dung đề" });
    await expect(body).toHaveValue("Nội dung V2 đã lưu.", { timeout: 20000 });
    const api = `**/api/m05/assignments/${id}/draft`;
    await page.route(api, (route) =>
      route.request().method() === "PUT" ? route.abort() : route.continue(),
    );
    await body.fill("Nội dung đang gõ trên máy A.");
    await new Promise((resolve) =>
      setTimeout(resolve, Math.max(0, publishAt.getTime() - Date.now()) + 50),
    );
    await runM05ScheduledPublish(ids.requestId);
    await expect(page.getByRole("heading", { name: /Sửa đề/ })).toBeVisible({
      timeout: 20000,
    });
    await expect(body).toHaveValue("Nội dung đang gõ trên máy A.");
    const after = await getAssignmentEditor(actor, id);
    expect(after.content.body).toBe("Nội dung V2 đã lưu.");
    expect(
      await owner.assignment.findUniqueOrThrow({
        where: { id },
        include: { currentRevision: true },
      }),
    ).toMatchObject({ currentRevision: { body: "Đây là đề V1." } });
  } finally {
    await context.close();
    await owner.session.deleteMany({ where: { userId: teacher.userId } });
  }
});

test("bản hẹn và hộp cập nhật vừa màn hình, có nhãn và trả lại focus", async ({
  page,
  baseURL,
}, info) => {
  test.skip(info.project.name !== "desktop", "một lần là đủ");
  test.setTimeout(180_000);
  const fixture = await m05Assignment(owner, {
    workspaceId: teacher.workspaceId,
    teacherId: teacher.userId,
    classId,
    status: "DRAFT",
    title: "Bài tập xem trước",
    body: "Viết một đoạn văn. ".repeat(35),
  });
  const id = fixture.assignment.id;
  const actor = {
    id: teacher.userId,
    role: "TEACHER" as const,
    requestId: ids.requestId,
  };
  const editor = await getAssignmentEditor(actor, id);
  await scheduleAssignment(actor, id, {
    expectedVersion: editor.version,
    draftToken: editor.draftToken,
    releaseId: null,
    publishAt: new Date(Date.now() + DAY),
  });
  await signIn(page, "/giaovien", ids.email("assignment-ui"), teacherPassword);
  await page.goto(`/giaovien/bai-tap/${id}/soan`);
  await page
    .getByRole("textbox", { name: "Tiêu đề" })
    .fill("Bài tập đang soạn V2");
  await saved(page);
  await expect(page.getByText("Có thay đổi chưa vào lịch hẹn")).toBeVisible();
  await page.getByRole("button", { name: "Xem bản đã hẹn" }).click();
  await expect(
    page
      .getByRole("dialog")
      .getByRole("heading", { name: "Bài tập xem trước" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  for (const locale of ["vi", "zh-CN"] as const) {
    for (const theme of ["light", "dark"] as const) {
      await page.context().addCookies([
        { name: "locale", value: locale, url: baseURL! },
        { name: "theme", value: theme, url: baseURL! },
      ]);
      await page.emulateMedia({ colorScheme: theme });
      for (const viewport of VIEWPORTS) {
        await page.setViewportSize(viewport);
        await page.goto(`/giaovien/bai-tap/${id}/soan`);
        await oneKindField(page);
        const label = locale === "vi" ? "Cập nhật lịch hẹn" : "更新定时发布";
        const trigger = page.getByRole("button", { name: label, exact: true });
        await trigger.click();
        const dialog = page.getByRole("dialog");
        await expect(dialog).toBeVisible();
        await expect(
          dialog.getByRole("button", { name: label }),
        ).toBeInViewport();
        expect(
          await dialog.evaluate(
            (element) => element.scrollWidth <= element.clientWidth + 1,
          ),
        ).toBe(true);
        await page.screenshot({
          path: join(
            tmpdir(),
            "qllh-m05-release-shots",
            `${viewport.name}-${locale}-${theme}.png`,
          ),
        });
        await page.keyboard.press("Escape");
        await expect(dialog).toBeHidden();
        await expect(trigger).toBeFocused();
      }
    }
  }
});

test("nhập mẫu Excel có hướng dẫn, làm bài tương tác và kiểm tra khả năng tiếp cận", async ({
  page,
  browser,
}, info) => {
  test.setTimeout(90_000);
  const created = await createAssignment(
    {
      id: teacher.userId,
      role: "TEACHER",
      requestId: ids.requestId,
    },
    { classId },
  );
  await signIn(page, "/giaovien", ids.email("assignment-ui"), teacherPassword);
  await page.goto(`/giaovien/bai-tap/${created.id}/soan`);
  await page
    .getByRole("textbox", { name: "Tiêu đề" })
    .fill("Quiz nhập từ Excel");
  const format = page.getByRole("group", { name: "Hình thức bài tập" });
  await format.getByText("Bài tập tương tác", { exact: true }).click();
  await expect(
    format.getByRole("radio", { name: /^Bài tập tương tác/ }),
  ).toBeChecked();
  await saved(page);
  await page
    .getByRole("button", { name: /Chọn một đáp án.*Một đáp án đúng/ })
    .click();
  const prompt = page.getByRole("textbox", { name: "Nội dung câu hỏi" });
  await expect(prompt).toBeFocused();
  await prompt.fill("Một cộng một bằng bao nhiêu?");
  await page.getByRole("textbox", { name: "Điểm", exact: true }).fill("1,5");
  await page.getByRole("textbox", { name: "Lựa chọn A" }).fill("1");
  const optionB = page.getByRole("textbox", { name: "Lựa chọn B" });
  await optionB.fill("2");
  await optionB.press("Enter");
  const optionC = page.getByRole("textbox", { name: "Lựa chọn C" });
  await expect(optionC).toBeFocused();
  await page.getByRole("button", { name: "Công bố", exact: true }).click();
  const optionIssue = page.getByRole("button", {
    name: "Câu 1 · Chưa nhập nội dung phương án C.",
  });
  await expect(optionIssue).toBeVisible();
  await optionIssue.click();
  await expect(optionC).toBeVisible();
  await optionC.fill("3");
  await page.getByRole("radio", { name: "Đáp án đúng · B" }).check();
  await expect(page.getByRole("combobox", { name: "Dạng câu" })).toBeHidden();
  await page.getByRole("button", { name: "Tùy chọn câu hỏi" }).click();
  await expect(page.getByRole("combobox", { name: "Dạng câu" })).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Mở tệp đính kèm của bài" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Tùy chọn câu hỏi" }).click();
  await page.getByRole("button", { name: "Thêm câu hỏi", exact: true }).click();
  await page
    .getByRole("button", { name: "Dạng câu hỏi khác", exact: true })
    .click();
  await page.getByRole("button", { name: "Điền bảng", exact: true }).click();
  await page
    .getByRole("textbox", { name: "Nội dung câu hỏi" })
    .fill("Điền số người tham gia.");
  await page.getByRole("button", { name: "Sửa tiêu đề hàng 1" }).click();
  await page
    .getByRole("textbox", { name: "Sửa tiêu đề hàng 1" })
    .fill("Thứ hai");
  await page.getByRole("button", { name: "Sửa tiêu đề cột 1" }).click();
  await page
    .getByRole("textbox", { name: "Sửa tiêu đề cột 1" })
    .fill("Số người");
  await page
    .getByRole("button", { name: "Ô Thứ hai · Số người", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Ô học viên điền", exact: true })
    .click();
  await page
    .getByRole("textbox", { name: "Đáp án chấp nhận", exact: true })
    .fill("12\nmười hai");
  await page
    .getByRole("button", { name: "Ô Hàng 2 · Số người", exact: true })
    .click();
  await page.getByRole("textbox", { name: "Nội dung hiện sẵn" }).fill("18");
  await page
    .getByText("Lượt làm và điều kiện làm bài", { exact: true })
    .click();
  const attempts = page.getByRole("spinbutton", { name: "Số lượt làm" });
  await expect(attempts).toHaveValue("");
  const shuffle = page.getByRole("checkbox", {
    name: "Trộn phương án lựa chọn",
  });
  await shuffle.check();
  await expect(attempts).toHaveValue("");
  await shuffle.uncheck();
  await attempts.fill("2");
  await page
    .getByRole("combobox", { name: "Điểm chính thức" })
    .selectOption("HIGHEST");
  await page.getByRole("combobox", { name: "Hiển thị đề" }).selectOption("ONE");
  if (info.project.name === "desktop")
    await page
      .getByRole("checkbox", { name: "Toàn màn hình khi làm bài" })
      .check();
  await saved(page);
  await audit(page);
  expect(
    await page
      .locator("#portal-content")
      .evaluate((element) => element.scrollWidth <= element.clientWidth + 1),
  ).toBe(true);

  const supplementary = page.getByText("Bài nộp bổ sung", { exact: true });
  await supplementary.click();
  const supplementalText = page.getByRole("checkbox", {
    name: "Văn bản",
    exact: true,
  });
  await expect(supplementalText).not.toBeChecked();
  await supplementalText.check();
  await page.getByRole("button", { name: "Xem trước", exact: true }).click();
  const preview = page.getByRole("dialog");
  await expect(
    preview.getByRole("textbox", { name: "Văn bản bổ sung" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await supplementalText.uncheck();
  await saved(page);

  const response = await page.request.get(
    `/api/m05/assignments/${created.id}/quiz-workbook?locale=vi`,
  );
  expect(response.ok()).toBe(true);
  const requireFromServices = createRequire(
    new URL("../../backend/services/package.json", import.meta.url),
  );
  const { Workbook } = requireFromServices(
    "exceljs",
  ) as typeof import("../../backend/services/node_modules/exceljs");
  const workbook = new Workbook();
  await workbook.xlsx.load(Uint8Array.from(await response.body()).buffer);
  expect(workbook.getWorksheet("Hướng dẫn")!.actualRowCount).toBeGreaterThan(
    10,
  );
  const questionSheet = workbook.getWorksheet("Câu hỏi")!;
  questionSheet.getRow(3).values = [
    "Đúng/Sai",
    "Hà Nội là thủ đô của Việt Nam.",
    "1",
    "",
    "",
    "",
    "",
    "",
    "",
    "Đúng",
  ];
  questionSheet.getRow(4).values = [
    "Điền chỗ trống",
    "Con [mèo|miu] đuổi chuột.",
    "1",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    "Tên con vật trong câu.",
  ];
  await page.getByRole("button", { name: "Nhập câu hỏi Excel" }).click();
  await page.getByLabel("Chọn tệp Excel đã điền").setInputFiles({
    name: "quiz.xlsx",
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: Buffer.from(await workbook.xlsx.writeBuffer()),
  });
  await expect(
    page.getByRole("heading", { name: /Xem trước dữ liệu nhập/ }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Thêm vào bản nháp" }).click();
  await saved(page);
  await page.getByRole("button", { name: "Công bố", exact: true }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Công bố" })
    .click();
  await expect(page).not.toHaveURL(/\/soan$/, { timeout: 20_000 });
  const destination = await m03Class(owner, {
    workspaceId: teacher.workspaceId,
    teacherId: teacher.userId,
    tag: `${suffix}copy`,
  });
  await page.getByRole("button", { name: "Thao tác khác" }).click();
  await page.getByRole("menuitem", { name: "Nhân bản" }).click();
  const copy = page.getByRole("dialog");
  await copy
    .getByRole("combobox", { name: "Lớp" })
    .selectOption(destination.id);
  const copiedResponse = page.waitForResponse((response) =>
    response.url().endsWith("/copy"),
  );
  await copy.getByRole("button", { name: "Tạo bản sao" }).click();
  const copied = await copiedResponse;
  expect(copied.status()).toBe(201);
  const { data } = (await copied.json()) as { data: { id: string } };
  await expect(page).toHaveURL(new RegExp(`/${data.id}/soan$`), {
    timeout: 20_000,
  });
  const copiedAssignment = await owner.assignment.findUniqueOrThrow({
    where: { id: data.id },
    include: { draftRevision: true, targets: true },
  });
  expect(copiedAssignment).toMatchObject({
    classId: destination.id,
    status: "DRAFT",
    targets: [],
  });
  expect(copiedAssignment.draftRevision?.quiz).toMatchObject({
    questions: expect.arrayContaining([
      expect.objectContaining({
        kind: "TABLE",
        table: expect.objectContaining({ rowLabels: ["Thứ hai", ""] }),
      }),
    ]),
  });
  const studentContext = await browser.newContext({
    viewport:
      info.project.name === "mobile"
        ? { width: 390, height: 844 }
        : { width: 1280, height: 900 },
  });
  try {
    const studentPage = await studentContext.newPage();
    await signIn(studentPage, "/hocvien", studentEmail, studentPassword);
    await studentPage.goto(`/hocvien/bai-tap/${created.id}`);
    const scoring = studentPage.getByText("Cách tính điểm", { exact: true });
    await scoring.click();
    await expect(
      studentPage.getByText(/Lấy lượt có tỷ lệ điểm cao nhất/),
    ).toBeVisible();
    await expect(
      studentPage.getByText(/Điền chỗ trống và điền bảng: cộng điểm/),
    ).toBeVisible();
    await scoring.click();
    await studentPage.getByRole("button", { name: "Bắt đầu làm bài" }).click();
    if (info.project.name === "desktop") {
      await expect
        .poll(() =>
          studentPage.evaluate(() => Boolean(document.fullscreenElement)),
        )
        .toBe(true);
      await studentPage.evaluate(() => document.exitFullscreen());
      await expect(
        studentPage.getByText("Bật lại toàn màn hình để tiếp tục làm bài."),
      ).toBeVisible();
      await expect(
        studentPage.getByRole("radio", { name: "2", exact: true }),
      ).toBeHidden();
      await studentPage
        .getByRole("button", { name: "Toàn màn hình khi làm bài" })
        .click();
      await expect
        .poll(() =>
          studentPage.evaluate(() => Boolean(document.fullscreenElement)),
        )
        .toBe(true);
    }
    await expect(
      studentPage.locator('[data-portal-shell="student"] [data-portal-header]'),
    ).toBeHidden();
    await expect(
      studentPage.locator(
        '[data-portal-shell="student"] [data-slot="sidebar"]',
      ),
    ).toBeHidden();
    const progress = studentPage.getByRole("progressbar", {
      name: "Tiến độ làm bài",
    });
    await expect(progress).toBeVisible();
    await expect(
      studentPage.getByPlaceholder("Viết bài làm của bạn…"),
    ).toHaveCount(0);
    await expect(
      studentPage.getByRole("textbox", { name: "Văn bản bổ sung" }),
    ).toHaveCount(0);
    expect(
      await progress.evaluate(
        (element) => getComputedStyle(element.closest("section")!).position,
      ),
    ).toBe("sticky");
    const firstQuestion = studentPage.getByRole("group", {
      name: "Câu 1",
      exact: true,
    });
    const firstOption = firstQuestion.getByRole("radio", {
      name: "1",
      exact: true,
    });
    const secondOption = firstQuestion.getByRole("radio", {
      name: "2",
      exact: true,
    });
    await expect(secondOption).toBeVisible();
    const boxes = await Promise.all([
      firstQuestion.boundingBox(),
      progress.boundingBox(),
      firstOption.boundingBox(),
      secondOption.boundingBox(),
    ]);
    const [questionBox, progressBox, optionABox, optionBBox] = boxes;
    if (info.project.name === "desktop") {
      expect(progressBox!.x).toBeGreaterThan(
        questionBox!.x + questionBox!.width - 1,
      );
      expect(Math.abs(optionABox!.y - optionBBox!.y)).toBeLessThan(2);
      expect(optionBBox!.x).toBeGreaterThan(optionABox!.x);
    } else {
      expect(progressBox!.y).toBeLessThan(questionBox!.y);
      expect(optionBBox!.y).toBeGreaterThan(optionABox!.y);
    }
    const choose = studentPage.getByRole("radio", {
      name: "Đúng",
      exact: true,
    });
    await studentPage.getByRole("radio", { name: "2", exact: true }).check();
    await expect(choose).toBeHidden();
    await studentPage.getByRole("button", { name: "Câu tiếp theo" }).click();
    const table = studentPage.getByRole("table", { name: "Bảng điền" });
    await expect(
      table.getByRole("columnheader", { name: "Số người" }),
    ).toBeVisible();
    await expect(
      table.getByRole("rowheader", { name: "Thứ hai" }),
    ).toBeVisible();
    await expect(table.getByText("18", { exact: true })).toBeVisible();
    await expect(table.getByText("mười hai")).toHaveCount(0);
    await expect(table.getByRole("textbox")).toHaveCount(1);
    await table.getByRole("textbox", { name: "Thứ hai · Số người" }).fill("12");
    await audit(studentPage);
    await studentPage.getByRole("button", { name: "Câu tiếp theo" }).click();
    await choose.check();
    await studentPage.getByRole("button", { name: "Câu tiếp theo" }).click();
    await studentPage
      .getByRole("textbox", { name: "Ô điền 1", exact: true })
      .fill("miu");
    await expect(studentPage.getByText("4/4 đã trả lời")).toBeVisible();
    await audit(studentPage);
    await studentPage
      .getByRole("button", { name: "Nộp bài", exact: true })
      .click();
    await studentPage
      .getByRole("dialog")
      .getByRole("button", { name: "Nộp bài" })
      .click();
    await expect(
      studentPage.getByRole("heading", {
        name: /nộp bài thành công|đã nộp bài/i,
      }),
    ).toBeVisible();
    const attempt = await owner.submissionAttempt.findFirstOrThrow({
      where: { revision: { assignmentId: created.id }, state: "SUBMITTED" },
    });
    expect(
      Object.values(attempt.quizAutoScores as Record<string, number>).sort(
        (a, b) => a - b,
      ),
    ).toEqual([100, 100, 100, 150]);
    await expect(
      studentPage.getByRole("button", { name: "Nộp bài", exact: true }),
    ).toBeHidden();
    await expect(secondOption).toBeChecked();
    await expect(secondOption).toBeDisabled();
    await page.goto(`/giaovien/cham-bai/${attempt.id}`);
    const total = page.getByRole("region", { name: "Tổng điểm lượt nộp" });
    await expect(total).toContainText("4.5 / 4.5");
    await expect(
      page.getByRole("region", { name: "Thông tin bài nộp" }),
    ).toContainText("Giờ nộp");
    await expect(
      page.getByRole("heading", { name: "Chấm theo câu" }),
    ).toBeVisible();
    await expect(
      page.getByRole("definition").filter({ hasText: "miu" }).first(),
    ).toBeVisible();
    const firstMark = page
      .getByRole("heading", {
        name: "Một cộng một bằng bao nhiêu?",
        exact: true,
      })
      .locator("xpath=ancestor::section[1]");
    const adjust = firstMark.getByRole("button", {
      name: "Sửa điểm hoặc nhận xét",
    });
    const questionPoints = firstMark.getByRole("spinbutton", {
      name: "Điểm / 1.5",
      exact: true,
    });
    await adjust.click();
    await questionPoints.fill("1.25");
    await expect(total).toContainText("4.25 / 4.5");
    await questionPoints.fill("1.5");
    await expect(total).toContainText("4.5 / 4.5");
    if (info.project.name === "mobile") {
      await page.getByRole("button", { name: "Mở điểm và nhận xét" }).click();
      await expect(total).toBeVisible();
    }
    await page
      .getByRole("button", { name: "Trả kết quả và chấm bài tiếp theo" })
      .click();
    await expect(page).toHaveURL(/\/giaovien\/cham-bai$/);
    await studentPage.reload();
    await expect(studentPage.getByText("4.5/4.5")).toBeVisible();
    await page.goto(`/giaovien/cham-bai/${attempt.id}`);
    if (info.project.name === "mobile")
      await page.getByRole("button", { name: "Chấm", exact: true }).click();
    await page.getByRole("button", { name: "Sửa kết quả" }).click();
    await expect(total).toContainText("Điểm đang sửa");
    if (info.project.name === "mobile")
      await page.getByRole("button", { name: "Bài làm", exact: true }).click();
    await adjust.click();
    await questionPoints.fill("1.25");
    await expect(total).toContainText("4.25 / 4.5");
    await expect(total).toContainText("Điểm đã trả trước đó: 4.5/4.5");
    if (info.project.name === "mobile")
      await page.getByRole("button", { name: "Mở điểm và nhận xét" }).click();
    await page
      .getByRole("textbox", { name: "Lý do sửa kết quả" })
      .fill("Đối chiếu lại điểm của câu đầu.");
    const returnCorrection = page.getByRole("button", {
      name: "Trả kết quả và chấm bài tiếp theo",
    });
    await expect(returnCorrection).toBeEnabled();
    await returnCorrection.click();
    await expect(page).toHaveURL(/\/giaovien\/cham-bai$/);
    await studentPage.reload();
    await expect(studentPage.getByText("4.25/4.5")).toBeVisible();
    await scoring.click();
    await expect(
      studentPage.getByText(/Lấy lượt có tỷ lệ điểm cao nhất/),
    ).toBeVisible();
    await scoring.click();
    await expect(
      studentPage.getByRole("button", { name: "Làm lượt tiếp theo" }),
    ).toBeVisible();
    await studentPage.goto("/hocvien/bai-tap");
    const retryCard = studentPage.getByRole("link", {
      name: /Quiz nhập từ Excel.*Làm lượt tiếp theo/,
    });
    await expect(retryCard).toBeVisible();
    await retryCard.click();
    await studentPage
      .getByRole("button", { name: "Làm lượt tiếp theo" })
      .click();
    await expect(
      studentPage.getByRole("radio", { name: "2", exact: true }),
    ).toBeVisible();
    await expect(
      studentPage.getByRole("radio", { name: "2", exact: true }),
    ).not.toBeChecked();
  } finally {
    await studentContext.close();
  }
});

test("thoát toàn màn hình và tự nộp phần đã lưu khi hết giờ", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "desktop", "Chrome fullscreen");
  const actor = {
    id: teacher.userId,
    role: "TEACHER" as const,
    requestId: ids.requestId,
  };
  const { id } = await createAssignment(actor, { classId });
  const editor = await getAssignmentEditor(actor, id);
  const draft = await saveAssignmentDraft(actor, id, {
    ...editor.content,
    ...editor.settings,
    title: "Bài kiểm tra có giới hạn thời gian",
    body: "",
    attachments: [],
    allowedForms: [],
    gradeMode: "NUMERIC",
    maxScore: 1,
    expectedVersion: editor.version,
    draftToken: editor.draftToken,
    quiz: {
      returnMode: "TEACHER",
      groups: [],
      questions: [
        {
          id: "timed-question",
          kind: "TRUE_FALSE",
          prompt: "Câu hỏi thử hết giờ",
          points: 100,
          groupId: null,
          media: [],
          choices: [],
          slots: [],
          key: { choices: ["TRUE"], accepted: {}, caseSensitive: true },
        },
      ],
      assessment: {
        attempts: 1,
        result: "LAST",
        layout: "ALL",
        minutes: 1,
        fullscreen: true,
        shuffleQuestions: false,
        shuffleOptions: false,
        trackTabSwitches: false,
      },
    },
  });
  await publishAssignment(actor, id, {
    expectedVersion: draft.version,
    draftToken: draft.draftToken,
  });

  await signIn(page, "/hocvien", studentEmail, studentPassword);
  await page.emulateMedia({ colorScheme: "dark" });
  await page.clock.install();
  await page.goto(`/hocvien/bai-tap/${id}`);
  await page.getByRole("button", { name: "Bắt đầu làm bài" }).click();
  await expect
    .poll(() => page.evaluate(() => Boolean(document.fullscreenElement)))
    .toBe(true);
  await page.getByRole("radio", { name: "Đúng", exact: true }).check();
  await expect
    .poll(async () => {
      const attempt = await owner.submissionAttempt.findFirst({
        where: {
          submission: {
            target: { assignmentId: id, membershipId: studentMembershipId },
          },
        },
      });
      return attempt?.quizAnswers;
    })
    .toEqual({ "timed-question": { choices: ["TRUE"] } });
  await page.getByRole("button", { name: "Nộp bài", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();

  const attempt = await owner.submissionAttempt.findFirstOrThrow({
    where: {
      submission: {
        target: { assignmentId: id, membershipId: studentMembershipId },
      },
    },
  });
  // Simulate the same elapsed time on the server and in the browser.
  await owner.submissionAttempt.update({
    where: { id: attempt.id },
    data: { createdAt: new Date(Date.now() - 61_000) },
  });
  const submitUrl = `**/api/m05/me/assignments/${id}/submit`;
  await page.route(
    submitUrl,
    (route) =>
      route.fulfill({
        status: 503,
        json: { error: { code: "NETWORK_ERROR" } },
      }),
    { times: 1 },
  );
  await page.clock.fastForward(61_000);
  await expect(
    page.getByRole("heading", { name: "Đã hết thời gian làm bài" }),
  ).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect
    .poll(() => page.evaluate(() => document.fullscreenElement))
    .toBeNull();
  await expect(page.getByText(/Không kết nối được máy chủ/)).toBeVisible();
  await page.getByRole("button", { name: "Nộp phần đã lưu" }).click();
  await expect(
    page.getByRole("heading", { name: "Bạn đã nộp bài!" }),
  ).toBeVisible();
  await expect(page.locator("[data-portal-header]")).toBeVisible();
  expect(
    await owner.submissionAttempt.findUnique({ where: { id: attempt.id } }),
  ).toMatchObject({
    state: "SUBMITTED",
    quizAutoScores: { "timed-question": 100 },
  });
});
