import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { saveClassSyllabus } from "@qllh/services";
import { cleanupFixtures, owner } from "../support/m01-fixtures";
import { cleanupM04, m04Document, m04Share } from "../support/m04-fixtures";
import { act, actSyllabus } from "../support/program-fixtures";
import {
  audit,
  programPortal,
  signIn,
  type ProgramPortal,
} from "../support/program-portal";

/*
 * E2E giao diện tab Chương trình (ADR 0013, ADR 0015; E12): `?tab=tai-lieu`
 * chuyển sang `chuong-trinh`, tự lưu, mọi trạng thái công bố, hai cổng. Kiểm
 * a11y và tràn ngang ở 360/390/768/1440 px, Việt/Anh/Trung, Sáng/Tối; ảnh ở
 * tests/e2e/screenshots/m04-lesson-program.
 */
const suffix = randomUUID().slice(0, 8);
const shots = "tests/e2e/screenshots/m04-lesson-program";
/** Chỉ lưu ảnh tiêu biểu cho gọn kho mã; mọi cỡ và ngôn ngữ vẫn được kiểm. */
const keepShot = (viewport: string, locale: string) =>
  ["390", "1440"].includes(viewport) && locale !== "en";
const SECRET = `Ghi chú bí mật ${suffix}`;
const TITLE = "Bài 5 — Hỏi đường";
let portal: ProgramPortal;
let student: Awaited<ReturnType<ProgramPortal["enrol"]>>;
let classId = "";
let mainId = "";
let emptyId = "";
let scheduledId = "";
let lockedId = "";
let sharedName = "";

test.beforeAll(async () => {
  portal = await programPortal(suffix, "program-ui");
  const { actor, teacher } = portal;
  classId = (await portal.addClass()).id;
  student = await portal.enrol(classId, "mai");
  const base = { workspaceId: teacher.workspaceId, teacherId: teacher.userId };
  sharedName = `Giáo trình lớp ${suffix}`;
  const shared = await m04Document(owner, { ...base, name: sharedName });
  await m04Share(owner, { ...base, versionId: shared.version.id, classId });

  const plan = (title: string) => ({
    title,
    objectives: "Hỏi và chỉ đường bằng 5 mẫu câu.",
    content: "Từ vựng: rẽ trái, rẽ phải, đi thẳng.\nMẫu câu: … ở đâu?",
    preparation: "Mang theo bản đồ khu phố.",
    studentNotes: "Học thuộc 5 mẫu câu, làm bài 3 trang 42.",
    teacherNote: SECRET,
    steps: [
      { title: "Khởi động", minutes: 10, note: "Trò chơi bản đồ" },
      { title: "Bài mới", minutes: 40, note: "" },
    ],
  });
  const done = await portal.addLesson(classId, -7, "COMPLETED");
  const hidden = await portal.addLesson(classId, -3, "COMPLETED");
  const main = await portal.addLesson(classId, 2);
  const scheduled = await portal.addLesson(classId, 5);
  const locked = await portal.addLesson(classId, 9);
  const empty = await portal.addLesson(classId, 12);
  await portal.addLesson(classId, 16, "DRAFT");
  await portal.addLesson(classId, 19, "CANCELLED");
  mainId = main.id;
  emptyId = empty.id;
  scheduledId = scheduled.id;
  lockedId = locked.id;
  await portal.plan(done.id, plan("Bài 3 — Chào hỏi"));
  await portal.plan(hidden.id, plan("Bài 4 — Số đếm"));
  await portal.plan(main.id, plan(TITLE));
  await portal.plan(scheduled.id, plan("Bài 6 — Gọi món"));
  await portal.plan(locked.id, plan("Bài 7 — Đặt phòng"));
  await act(actor, classId, [done.id, hidden.id, main.id], "PUBLISH_NOW");
  await act(actor, classId, hidden.id, "HIDE");
  await act(actor, classId, scheduled.id, "SCHEDULE", {
    release: { mode: "BEFORE_START", offsetMinutes: 1440 },
  });
  await portal.plan(main.id, {
    ...plan(TITLE),
    content: "Từ vựng mới: ngã tư, vòng xuyến.",
  });
  await saveClassSyllabus(actor, classId, {
    overview: "Khóa 24 buổi, mục tiêu A2.\nMỗi tuần hai buổi.",
    expectedVersion: 0,
  });
  await actSyllabus(actor, classId, "PUBLISH_NOW");
});

test.afterAll(async () => {
  await cleanupM04(owner, [portal.teacher.workspaceId]);
  await cleanupFixtures(suffix);
  await owner.$disconnect();
});

const VIEWPORTS = [
  { name: "360", width: 360, height: 740 },
  { name: "390", width: 390, height: 844 },
  { name: "768", width: 768, height: 1024 },
  { name: "1440", width: 1440, height: 900 },
];
const LOOKS = [
  ["vi", "light"],
  ["zh-CN", "dark"],
  ["en", "light"],
] as const;

test("tab cũ chuyển hướng; tổng quan và giáo án tự lưu, tải lại vẫn còn", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "desktop", "cùng một luồng ở hai khung nhìn");
  await signIn(page, "/giaovien", portal.teacherLogin);
  await page.goto(`/giaovien/lop-hoc/${classId}?tab=tai-lieu`);
  await expect(page).toHaveURL(/tab=chuong-trinh/);
  const overview = page.getByRole("textbox", {
    name: "Tổng quan chương trình",
  });
  await overview.fill("Khóa 24 buổi, mục tiêu A2.\nMỗi tuần ba buổi.");
  await expect(page.getByRole("status").getByText("Đã lưu")).toBeVisible({
    timeout: 10_000,
  });
  await expect(
    page.getByRole("button", { name: "Cập nhật tổng quan" }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: sharedName })).toBeVisible();

  await page.goto(
    `/giaovien/lop-hoc/${classId}?tab=chuong-trinh&buoi=${emptyId}`,
  );
  const title = page.getByRole("textbox", { name: "Tên bài", exact: true });
  await title.fill("Bài 8 — Mua sắm");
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
  await expect(title).toHaveValue("Bài 8 — Mua sắm");
  await expect(page.getByRole("textbox", { name: "Tên bước 1" })).toHaveValue(
    "Khởi động bằng ảnh",
  );
});

test("giáo viên: mọi cỡ màn, ngôn ngữ, Sáng/Tối", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "tự đổi khung nhìn bên trong");
  test.setTimeout(600_000);
  const url = info.project.use.baseURL!;
  await signIn(page, "/giaovien", portal.teacherLogin);
  for (const [locale, theme] of LOOKS) {
    await page.context().addCookies([
      { name: "locale", value: locale, url },
      { name: "theme", value: theme, url },
    ]);
    await page.emulateMedia({ colorScheme: theme });
    for (const viewport of VIEWPORTS) {
      const shot = async (name: string) =>
        keepShot(viewport.name, locale) &&
        page.screenshot({
          path: `${shots}/teacher-${viewport.name}-${locale}-${theme}-${name}.png`,
          fullPage: true,
        });
      await page.setViewportSize(viewport);
      await page.goto(`/giaovien/lop-hoc/${classId}?tab=chuong-trinh`);
      await expect(page.getByRole("link", { name: sharedName })).toBeVisible();
      await audit(page);
      await shot("overview");
      for (const [name, id] of [
        ["lesson", mainId],
        ["scheduled", scheduledId],
      ] as const) {
        await page.goto(
          `/giaovien/lop-hoc/${classId}?tab=chuong-trinh&buoi=${id}`,
        );
        await expect(page.getByRole("tab").first()).toBeVisible();
        await audit(page);
        await shot(name);
      }
    }
  }
});

test("học viên: chỉ đọc bản đã công bố ở mọi cỡ màn", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "desktop", "tự đổi khung nhìn bên trong");
  test.setTimeout(600_000);
  const url = info.project.use.baseURL!;
  await signIn(page, "/hocvien", student);
  await page.goto(`/hocvien/lop-hoc/${student.membershipId}?tab=tai-lieu`);
  await expect(page).toHaveURL(/tab=chuong-trinh/);
  for (const [locale, theme] of LOOKS) {
    await page.context().addCookies([
      { name: "locale", value: locale, url },
      { name: "theme", value: theme, url },
    ]);
    await page.emulateMedia({ colorScheme: theme });
    for (const viewport of VIEWPORTS) {
      const shot = async (name: string) =>
        keepShot(viewport.name, locale) &&
        page.screenshot({
          path: `${shots}/student-${viewport.name}-${locale}-${theme}-${name}.png`,
          fullPage: true,
        });
      await page.setViewportSize(viewport);
      await page.goto(
        `/hocvien/lop-hoc/${student.membershipId}?tab=chuong-trinh`,
      );
      await expect(page.getByText(sharedName)).toBeVisible();
      // Tên bài chưa công bố không xuất hiện ở bất kỳ đâu.
      await expect(page.getByText("Đặt phòng")).toHaveCount(0);
      await expect(page.getByText("Gọi món")).toHaveCount(0);
      await audit(page);
      await shot("overview");
      await page.goto(
        `/hocvien/lop-hoc/${student.membershipId}?tab=chuong-trinh&buoi=${mainId}`,
      );
      await expect(page.getByText("rẽ trái, rẽ phải")).toBeVisible();
      for (const hidden of [SECRET, "Trò chơi bản đồ", "vòng xuyến"])
        await expect(page.getByText(hidden)).toHaveCount(0);
      await expect(page.getByRole("textbox")).toHaveCount(0);
      await audit(page);
      await shot("lesson");
      await page.goto(
        `/hocvien/lop-hoc/${student.membershipId}?tab=chuong-trinh&buoi=${lockedId}`,
      );
      await expect(page.locator("section[role=status]")).toBeVisible();
      await audit(page);
      await shot("locked");
    }
  }
});
