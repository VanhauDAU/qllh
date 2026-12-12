import { randomUUID } from "node:crypto";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { runProgramReleases } from "@qllh/services";
import { cleanupFixtures, owner } from "../support/m01-fixtures";
import { cleanupM04, m04Document, m04Share } from "../support/m04-fixtures";
import { act } from "../support/program-fixtures";
import {
  audit,
  programPortal,
  signIn,
  type ProgramPortal,
} from "../support/program-portal";

/*
 * E2E công bố chương trình (ADR 0015, thiết kế 14.3: E01–E11). Giáo viên và
 * học viên đăng nhập thật ở hai trình duyệt riêng; mốc hẹn được lùi thẳng trong
 * database rồi gọi đúng hàm quét của worker, không chờ theo đồng hồ.
 */
const suffix = randomUUID().slice(0, 8);
const PUBLIC_V1 = `Nội dung thứ nhất ${suffix}`;
const PUBLIC_V2 = `Nội dung thứ hai ${suffix}`;
const SECRET = `Đáp án riêng ${suffix}`;
const STEP = `Bước dạy kín ${suffix}`;
const shots = "tests/e2e/screenshots/m04-lesson-program";
let portal: ProgramPortal;
let classId = "";
let mai: Awaited<ReturnType<ProgramPortal["enrol"]>>;
let outsider: Awaited<ReturnType<ProgramPortal["enrol"]>>;
let sharedName = "";
let teacherContext: BrowserContext;
let studentContext: BrowserContext;
let teacher: Page;
let student: Page;
let days = 0;

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ browser }, info) => {
  test.setTimeout(180_000);
  portal = await programPortal(suffix, "publish-ui");
  classId = (await portal.addClass()).id;
  const otherClass = await portal.addClass();
  mai = await portal.enrol(classId, "mai");
  outsider = await portal.enrol(otherClass.id, "khac");
  const options = {
    baseURL: info.project.use.baseURL,
    viewport: info.project.use.viewport,
    isMobile: info.project.use.isMobile,
    hasTouch: info.project.use.hasTouch,
  };
  teacherContext = await browser.newContext(options);
  studentContext = await browser.newContext(options);
  teacher = await teacherContext.newPage();
  student = await studentContext.newPage();
  await signIn(teacher, "/giaovien", portal.teacherLogin);
  await signIn(student, "/hocvien", mai);
});

test.afterAll(async () => {
  await teacherContext?.close();
  await studentContext?.close();
  if (portal) await cleanupM04(owner, [portal.teacher.workspaceId]);
  await cleanupFixtures(suffix);
  await owner.$disconnect();
});

/** Một buổi sắp tới đã soạn đủ phần học viên lẫn phần nội bộ. */
async function plannedLesson(title: string, content = PUBLIC_V1) {
  days += 2;
  const lesson = await portal.addLesson(classId, days + 1);
  await portal.plan(lesson.id, {
    title,
    content,
    teacherNote: SECRET,
    steps: [{ title: STEP, minutes: 10, note: SECRET }],
  });
  return lesson;
}
const openTeacher = async (lessonId = "", page = teacher) => {
  await page.goto(
    `/giaovien/lop-hoc/${classId}?tab=chuong-trinh${lessonId ? `&buoi=${lessonId}` : ""}`,
  );
  if (lessonId) await expect(page.getByRole("tab").first()).toBeVisible();
};
const openStudent = async (lessonId = "", page = student) => {
  await page.goto(
    `/hocvien/lop-hoc/${mai.membershipId}?tab=chuong-trinh${lessonId ? `&buoi=${lessonId}` : ""}`,
  );
};
/** Nút chính: máy tính ở khung trạng thái, điện thoại ở thanh nổi (tên ngắn). */
const cta = (name: RegExp, page = teacher) =>
  page.getByRole("button", { name }).filter({ visible: true }).first();
const dialog = (page = teacher) => page.getByRole("dialog");
async function confirm(name: string, page = teacher) {
  await dialog(page).getByRole("button", { name, exact: true }).click();
  await expect(dialog(page)).toHaveCount(0);
}
/** Nội dung trang và mọi phản hồi API học viên đã nhận đều không có chữ kín. */
async function expectNoLeak(page: Page, extra: string[] = []) {
  const html = await page.content();
  for (const text of [SECRET, STEP, ...extra]) expect(html).not.toContain(text);
}

test("E01, E02: học viên thấy lịch trước, chỉ thấy nội dung sau khi công bố", async () => {
  const lesson = await plannedLesson("Bài 1 — Chào hỏi");
  const payloads: string[] = [];
  student.on("response", async (response) => {
    if (response.url().includes("/api/m04/me/"))
      payloads.push(await response.text().catch(() => ""));
  });
  await openStudent(lesson.id);
  await expect(
    student.getByText("Nội dung buổi học chưa mở").first(),
  ).toBeVisible();
  await expect(student.getByText(PUBLIC_V1)).toHaveCount(0);

  await openTeacher(lesson.id);
  await cta(/^Công bố( nội dung)?$/).click();
  await dialog()
    .getByRole("button", { name: "Xem trước bản học viên" })
    .click();
  await expect(dialog().getByText(PUBLIC_V1)).toBeVisible();
  await expect(dialog().getByText(SECRET)).toHaveCount(0);
  await expect(dialog().getByText(STEP)).toHaveCount(0);
  await audit(teacher);
  await teacher.screenshot({
    path: `${shots}/dialog-publish-${test.info().project.name}.png`,
  });
  // Bàn phím: đổi lựa chọn bằng mũi tên rồi quay lại "ngay".
  await dialog().getByRole("radio", { name: "Ngay bây giờ" }).focus();
  await teacher.keyboard.press("ArrowDown");
  await expect(
    dialog().getByRole("radio", { name: "Trước buổi học" }),
  ).toBeChecked();
  await expect(
    dialog().getByRole("button", { name: "Xác nhận hẹn" }),
  ).toBeEnabled();
  await teacher.keyboard.press("ArrowUp");
  await confirm("Công bố ngay");
  await expect(
    teacher
      .getByRole("region", { name: /^Nội dung học viên Đã công bố/ })
      .first(),
  ).toBeVisible();

  // Màn học viên đang mở tự cập nhật.
  await expect(student.getByText(PUBLIC_V1)).toBeVisible({ timeout: 20_000 });
  await expectNoLeak(student);
  expect(payloads.join("")).not.toContain(SECRET);
  expect(payloads.join("")).not.toContain(STEP);
});

test("E03: sửa sau khi công bố không đổi bản học viên cho tới khi cập nhật", async () => {
  const lesson = await plannedLesson("Bài 2 — Số đếm");
  await act(portal.actor, classId, lesson.id, "PUBLISH_NOW");
  await openTeacher(lesson.id);
  // Chỉ sửa phần nội bộ: không báo có sửa đổi chưa công bố.
  await teacher
    .getByRole("textbox", { name: "Ghi chú riêng" })
    .fill(`${SECRET} thêm`);
  await expect(
    teacher.getByRole("button", { name: /^Cập nhật( bản công bố)?$/ }),
  ).toHaveCount(0);
  await teacher
    .getByRole("textbox", { name: "Nội dung chính" })
    .fill(PUBLIC_V2);
  await expect(cta(/^Cập nhật( bản công bố)?$/)).toBeVisible();
  await expect(
    teacher.getByRole("status").getByText("Đã lưu").filter({ visible: true }),
  ).toBeVisible({ timeout: 10_000 });
  await openStudent(lesson.id);
  await expect(student.getByText(PUBLIC_V1)).toBeVisible();
  await expectNoLeak(student, [PUBLIC_V2]);

  await cta(/^Cập nhật( bản công bố)?$/).click();
  await confirm("Cập nhật ngay");
  await expect(student.getByText(PUBLIC_V2)).toBeVisible({ timeout: 20_000 });

  // Lịch sử có hai bản, xem lại được bản đầu.
  await teacher.getByRole("tab", { name: /^Lịch sử/ }).click();
  await teacher.getByRole("button", { name: "Xem bản 1" }).click();
  await expect(teacher.getByText(PUBLIC_V1)).toBeVisible();
});

test("E04, E05: hẹn giờ giữ nguyên bản đã chốt; đổi lịch, hủy hẹn", async () => {
  const lesson = await plannedLesson("Bài 3 — Giờ giấc");
  await openTeacher(lesson.id);
  await cta(/^Công bố( nội dung)?$/).click();
  await dialog().getByRole("radio", { name: "Trước buổi học" }).check();
  await confirm("Xác nhận hẹn");
  await expect(teacher.getByText(/Dự kiến mở lúc/).first()).toBeVisible();
  await openStudent(lesson.id);
  await expect(student.getByText(/Giáo viên dự kiến mở lúc/)).toBeVisible();
  await expectNoLeak(student, [PUBLIC_V1]);

  // Đổi lịch sang lúc bắt đầu buổi.
  await cta(/^Xem lịch( công bố)?$/).click();
  await teacher.getByRole("button", { name: "Đổi lịch" }).click();
  await dialog().getByRole("radio", { name: "Khi buổi học bắt đầu" }).check();
  await confirm("Đổi lịch");
  const [release] = await owner.lessonPlanRelease.findMany({
    where: { lessonId: lesson.id, status: "PENDING" },
  });
  expect(release!.mode).toBe("AT_START");
  expect(release!.dueAt!.toISOString()).toBe(lesson.startsAt.toISOString());

  // Sửa bản soạn sau khi hẹn: báo rõ, bản đã chốt không đổi.
  await teacher
    .getByRole("textbox", { name: "Nội dung chính" })
    .fill(PUBLIC_V2);
  await expect(
    teacher.getByText(/Nội dung đã sửa chưa nằm trong bản đã hẹn/).first(),
  ).toBeVisible();
  await expect(
    teacher.getByRole("status").getByText("Đã lưu").filter({ visible: true }),
  ).toBeVisible({ timeout: 10_000 });

  // Tới giờ: dời buổi về vừa rồi (giữ lịch khớp mốc) rồi chạy lượt quét.
  const now = Date.now() - 60_000;
  await owner.lesson.update({
    where: { id: lesson.id },
    data: { startsAt: new Date(now), endsAt: new Date(now + 90 * 60_000) },
  });
  await owner.lessonPlanRelease.update({
    where: { id: release!.id },
    data: { dueAt: new Date(now) },
  });
  await runProgramReleases(`e2e-${suffix}`);
  await openStudent(lesson.id);
  await expect(student.getByText(PUBLIC_V1)).toBeVisible();
  await expectNoLeak(student, [PUBLIC_V2]);
  await owner.lesson.update({
    where: { id: lesson.id },
    data: { startsAt: lesson.startsAt, endsAt: lesson.endsAt },
  });

  // Hủy hẹn: bản đang mở không đổi.
  await act(portal.actor, classId, lesson.id, "SCHEDULE", {
    release: { mode: "ON_COMPLETION" },
  });
  await openTeacher(lesson.id);
  await cta(/^Xem lịch( công bố)?$/).click();
  await teacher.getByRole("button", { name: "Hủy hẹn" }).click();
  await confirm("Hủy lịch công bố");
  await expect(cta(/^Cập nhật( bản công bố)?$/)).toBeVisible();
  await openStudent(lesson.id);
  await expect(student.getByText(PUBLIC_V1)).toBeVisible();
});

test("E06: hai thiết bị cùng sửa thì không mất bản soạn, phải xác nhận lại", async () => {
  const lesson = await plannedLesson("Bài 4 — Gia đình");
  await openTeacher(lesson.id);
  const second = await teacherContext.newPage();
  await openTeacher(lesson.id, second);
  // Máy 1 mở hộp và đã thấy bản xem trước; máy 2 sửa và lưu trước khi máy 1 xác nhận.
  await cta(/^Công bố( nội dung)?$/).click();
  await expect(
    dialog().getByRole("button", { name: "Công bố ngay", exact: true }),
  ).toBeEnabled();
  await second.getByRole("textbox", { name: "Nội dung chính" }).fill(PUBLIC_V2);
  await expect(
    second.getByRole("status").getByText("Đã lưu").filter({ visible: true }),
  ).toBeVisible({ timeout: 10_000 });
  await dialog()
    .getByRole("button", { name: "Công bố ngay", exact: true })
    .click();
  await expect(dialog().getByRole("alert")).toContainText("vừa thay đổi");
  expect(
    await owner.lessonPlanPublication.count({
      where: { lessonId: lesson.id, visibility: "VISIBLE" },
    }),
  ).toBe(0);
  // Bản mới nhất hiện trong hộp; xác nhận lần nữa thì công bố đúng bản đó.
  await dialog()
    .getByRole("button", { name: "Xem trước bản học viên" })
    .click();
  await expect(dialog().getByText(PUBLIC_V2)).toBeVisible();
  await confirm("Công bố ngay");
  await second.close();
  await openStudent(lesson.id);
  await expect(student.getByText(PUBLIC_V2)).toBeVisible();
});

test("E07: chọn nhiều, loại buổi không đủ điều kiện rồi công bố một lượt", async () => {
  const project = test.info().project.name;
  const first = await plannedLesson("Bài 5 — Mua sắm");
  const second = await plannedLesson("Bài 6 — Nhà hàng");
  days += 2;
  const empty = await portal.addLesson(classId, days + 1);
  await openTeacher();
  if (project === "mobile")
    await teacher.getByRole("button", { name: /^Chọn buổi học/ }).click();
  await teacher
    .getByRole("button", { name: "Chọn nhiều" })
    .filter({ visible: true })
    .click();
  for (const lesson of [first, second, empty])
    await teacher
      .getByRole("checkbox", { name: `Chọn buổi ${lesson.code}` })
      .filter({ visible: true })
      .check();
  await expect(
    teacher.getByText(/^Đã chọn 3\//).filter({ visible: true }),
  ).toBeVisible();
  await teacher.screenshot({
    path: `${shots}/select-${project}.png`,
  });
  await teacher
    .getByRole("button", { name: "Công bố ngay" })
    .filter({ visible: true })
    .click();
  await expect(
    dialog().getByText("Nội dung học viên đang trống."),
  ).toBeVisible();
  await expect(
    dialog().getByRole("button", { name: "Công bố ngay", exact: true }),
  ).toBeDisabled();
  await audit(teacher);
  await teacher.screenshot({ path: `${shots}/bulk-${project}.png` });
  await dialog()
    .getByRole("button", { name: "Loại 1 buổi không đủ điều kiện" })
    .click();
  await confirm("Công bố ngay");
  const rows = await owner.lessonPlanPublication.findMany({
    where: { lessonId: { in: [first.id, second.id, empty.id] } },
  });
  expect(rows.map((row) => row.visibility)).toEqual(["VISIBLE", "VISIBLE"]);
});

test("E08: ẩn rồi hiện lại; tài liệu không đổi quyền", async () => {
  const lesson = await plannedLesson("Bài 7 — Giao thông");
  sharedName = `Giáo trình ${suffix}`;
  const base = {
    workspaceId: portal.teacher.workspaceId,
    teacherId: portal.teacher.userId,
  };
  const file = await m04Document(owner, { ...base, name: sharedName });
  await m04Share(owner, { ...base, versionId: file.version.id, classId });
  await act(portal.actor, classId, lesson.id, "PUBLISH_NOW");
  await openStudent(lesson.id);
  await expect(student.getByText(PUBLIC_V1)).toBeVisible();

  await openTeacher(lesson.id);
  await teacher.getByRole("button", { name: "Thao tác công bố khác" }).click();
  await teacher.getByRole("menuitem", { name: "Ẩn nội dung" }).click();
  await expect(dialog()).toContainText("Tài liệu đã chia sẻ không bị thu hồi");
  await confirm("Ẩn nội dung");
  // Học viên đang mở màn: nội dung biến mất không cần tải lại.
  await expect(student.getByText(PUBLIC_V1)).toHaveCount(0, {
    timeout: 20_000,
  });
  await expectNoLeak(student, [PUBLIC_V1]);
  await openStudent();
  await expect(student.getByText(sharedName)).toBeVisible();

  await cta(/^Hiện lại( nội dung)?$/).click();
  await confirm("Hiện lại nội dung");
  await openStudent(lesson.id);
  await expect(student.getByText(PUBLIC_V1)).toBeVisible();
});

test("E09: tổng quan soạn, công bố, cập nhật và ẩn riêng", async () => {
  const one = `Khóa học A2 ${suffix}`;
  const two = `Khóa học B1 ${suffix}`;
  const overview = teacher.getByRole("textbox", {
    name: "Tổng quan chương trình",
  });
  await openTeacher();
  await overview.fill(one);
  await openStudent();
  await expect(
    student.getByText("Giáo viên chưa công bố tổng quan của lớp."),
  ).toBeVisible();
  await teacher.getByRole("button", { name: "Công bố tổng quan" }).click();
  await confirm("Công bố ngay");
  await expect(student.getByText(one)).toBeVisible({ timeout: 20_000 });

  await overview.fill(two);
  await teacher.getByRole("button", { name: "Cập nhật tổng quan" }).click();
  await expect(dialog().getByText(two)).toBeVisible();
  await confirm("Công bố ngay");
  await expect(student.getByText(two)).toBeVisible({ timeout: 20_000 });

  await teacher
    .getByRole("button", { name: "Thao tác khác với tổng quan" })
    .click();
  await teacher.getByRole("menuitem", { name: "Ẩn tổng quan" }).click();
  await confirm("Ẩn tổng quan");
  await expect(student.getByText(two)).toHaveCount(0, { timeout: 20_000 });
  // Lộ trình buổi vẫn còn khi tổng quan bị ẩn.
  await expect(
    student
      .getByRole("button", { name: /Bài 1 — Chào hỏi/ })
      .filter({ visible: true })
      .first(),
  ).toBeVisible();
});

test("E10: mất phản hồi giữa chừng thì kiểm tra lại, không công bố hai lần", async () => {
  const lesson = await plannedLesson("Bài 8 — Thời tiết");
  await openTeacher(lesson.id);
  await cta(/^Công bố( nội dung)?$/).click();
  const action = `**/api/m04/classes/${classId}/program-publication/actions`;
  // Máy chủ đã làm xong nhưng câu trả lời không về tới trình duyệt.
  await teacher.route(action, async (route) => {
    await route.fetch();
    await route.abort("connectionreset");
  });
  await dialog()
    .getByRole("button", { name: "Công bố ngay", exact: true })
    .click();
  await expect(dialog().getByRole("alert")).toContainText(
    "Chưa xác định kết quả",
  );
  await teacher.screenshot({
    path: `${shots}/dialog-unknown-${test.info().project.name}.png`,
  });
  await teacher.unroute(action);
  await dialog().getByRole("button", { name: "Kiểm tra kết quả" }).click();
  await expect(dialog()).toHaveCount(0);
  expect(
    await owner.lessonPlanPublicRevision.count({
      where: { lessonId: lesson.id },
    }),
  ).toBe(1);
  expect(
    await owner.auditEvent.count({
      where: {
        targetId: lesson.id,
        action: "m04.program.publication.published",
      },
    }),
  ).toBe(1);
});

test("E11: học viên lớp khác và liên kết cũ không lộ nội dung", async ({
  browser,
}, info) => {
  const lesson = await plannedLesson("Bài 9 — Sức khỏe");
  await act(portal.actor, classId, lesson.id, "PUBLISH_NOW");
  const context = await browser.newContext({
    baseURL: info.project.use.baseURL,
  });
  const page = await context.newPage();
  await signIn(page, "/hocvien", outsider);
  const denied = await page.request.get(
    `/api/m04/me/classes/${mai.membershipId}/program/lessons/${lesson.id}`,
  );
  expect(denied.status()).toBe(404);
  expect(await denied.text()).not.toContain(PUBLIC_V1);
  await openStudent(lesson.id, page);
  await expect(page.getByText(PUBLIC_V1)).toHaveCount(0);
  await context.close();

  // Buổi bị hủy: liên kết cũ báo rõ và về Tổng quát.
  await owner.lesson.update({
    where: { id: lesson.id },
    data: {
      status: "CANCELLED",
      cancelledAt: new Date(),
      cancelReason: "Thử nghiệm",
    },
  });
  await openStudent(lesson.id);
  await expect(student.getByText("Buổi này không còn khả dụng.")).toBeVisible();
  await expect(student.getByText(PUBLIC_V1)).toHaveCount(0);
});
