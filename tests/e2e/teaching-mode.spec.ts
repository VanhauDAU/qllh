import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { lessonHref } from "../../frontend/src/features/teaching/links";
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
import { m04Document } from "../support/m04-fixtures";

const zone = "Asia/Ho_Chi_Minh";
const suffix = randomUUID().slice(0, 8);
const ids = fixtureIds(suffix);
const password = `Day-hoc-${suffix}-Moon!`;
const minute = 60_000;
const steps = [
  { title: "Khởi động", minutes: 5, note: "" },
  { title: "Luyện tập", minutes: 20, note: "" },
];
let teacher: { workspaceId: string; userId: string };
let klass: Awaited<ReturnType<typeof m03Class>>;
let lesson: Awaited<ReturnType<typeof m03Lesson>>;
let members: string[];
let names: string[];
let studentUserId: string;

test.use({ timezoneId: zone });
test.setTimeout(120_000);

async function createLesson(
  startsAt: Date,
  status: Parameters<typeof m03Lesson>[1]["status"] = "SCHEDULED",
  minutes = 60,
) {
  const row = await m03Lesson(owner, {
    workspaceId: teacher.workspaceId,
    teacherId: teacher.userId,
    classId: klass.id,
    startsAt,
    status,
    minutes,
    mode: "IN_PERSON",
  });
  return owner.lesson.update({
    where: { id: row.id },
    data: {
      localOrigin: {
        localDate: localDate(row.startsAt),
        startLocal: localTime(row.startsAt),
        endLocal: localTime(row.endsAt),
      },
    },
  });
}

const localDate = (date: Date) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
const localTime = (date: Date) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: zone,
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);

test.beforeEach(async () => {
  teacher = await activeTeacher(suffix, "teaching", password);
  klass = await m03Class(owner, {
    workspaceId: teacher.workspaceId,
    teacherId: teacher.userId,
    tag: suffix,
    mode: "IN_PERSON",
  });
  members = [];
  names = [];
  // Email trong database phải viết thường, nên phần phân biệt cũng viết thường.
  for (const token of ["an", "binh"]) {
    const { user, student } = await m03Student(owner, {
      workspaceId: teacher.workspaceId,
      suffix: `${suffix}${token}`,
      name: token,
      code: `HV${members.length}${suffix}`,
    });
    if (!names.length) studentUserId = user.id;
    names.push(user.name);
    const membership = await m03Membership(owner, {
      workspaceId: teacher.workspaceId,
      classId: klass.id,
      studentId: student.id,
      joinedAt: new Date(Date.now() - 30 * 24 * 60 * minute),
    });
    members.push(membership.id);
  }
  lesson = await createLesson(new Date(Date.now() - 120 * minute));
});

test.afterEach(() => cleanupFixtures(suffix));
test.afterAll(() => owner.$disconnect());

async function dismissReminder(page: Page) {
  await page.addLocatorHandler(
    page.getByRole("dialog", { name: /đang bắt đầu/i }),
    (dialog) => dialog.getByRole("button", { name: "Đóng" }).click(),
  );
}

async function signIn(page: Page) {
  await resetLoopbackSignInLimit();
  await dismissReminder(page);
  await page.goto("/giaovien");
  await page
    .getByRole("textbox", { name: "Email" })
    .fill(ids.email("teaching"));
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Đăng nhập", exact: true }),
  ).toHaveCount(0);
}

async function openLesson(page: Page, id = lesson.id) {
  await page.goto(lessonHref(id));
  await expect(
    page.getByRole("heading", { name: klass.name, exact: true }),
  ).toBeVisible();
}

function markGroup(page: Page, student = names[0]!) {
  return page.getByRole("radiogroup", {
    name: `Điểm danh ${student}`,
    exact: true,
  });
}

async function mark(page: Page, name: string, status: string, expected = 200) {
  const saved = page.waitForResponse(
    (res) =>
      res.url().endsWith(`/lessons/${lesson.id}/attendance/draft`) &&
      res.request().method() === "PUT",
  );
  await markGroup(page, name)
    .getByRole("radio", { name: status, exact: true })
    .click();
  expect((await saved).status()).toBe(expected);
}

async function selectSection(
  page: Page,
  id: "plan" | "materials",
  label: string,
) {
  const pane = page.locator(`#teach-${id}`);
  await expect(pane).toBeAttached();
  if (!(await pane.isVisible()))
    await page.getByRole("button", { name: label, exact: true }).click();
  await expect(pane).toBeVisible();
  return pane;
}

async function finishDialog(page: Page) {
  await page
    .getByRole("button", { name: "Kết thúc buổi", exact: true })
    .click();
  const dialog = page.getByRole("alertdialog", { name: "Kết thúc buổi" });
  await expect(dialog).toBeVisible();
  return dialog;
}

async function createPlan() {
  return owner.lessonPlan.create({
    data: {
      lessonId: lesson.id,
      workspaceId: teacher.workspaceId,
      title: "Bài học thử",
      objectives: "Ôn các mẫu câu",
      steps,
      createdById: teacher.userId,
      updatedById: teacher.userId,
    },
  });
}

test("TM-01 — mở từ Lịch dạy và quay về đúng ngày, kiểu xem, bộ lọc", async ({
  page,
}, info) => {
  await signIn(page);
  const date = localDate(lesson.startsAt);
  await page.goto(`/giaovien/lich-day?view=month&date=${date}&day=${date}`);
  await page
    .getByLabel("Khóa học", { exact: true })
    .selectOption(klass.courseId);
  await page.getByLabel("Lớp", { exact: true }).selectOption(klass.id);
  await page
    .getByLabel("Trạng thái", { exact: true })
    .selectOption("SCHEDULED");
  const filtered = page.url();
  const card = page
    .locator(`a[href="${lessonHref(lesson.id)}"]`)
    .filter({ visible: true })
    .first();
  await expect(card).toBeVisible();
  if (info.project.name === "desktop") {
    const [tab] = await Promise.all([
      // Tab mở bằng phím Ctrl/⌘ không có opener nên không phát sự kiện "popup".
      page.context().waitForEvent("page"),
      card.click({ modifiers: ["ControlOrMeta"] }),
    ]);
    await expect(tab).toHaveURL(new RegExp(`${lessonHref(lesson.id)}$`));
    await tab.close();
    expect(page.url()).toBe(filtered);
  }
  await card.click();
  await expect(page).toHaveURL(new RegExp(`${lessonHref(lesson.id)}$`));
  await page.getByRole("link", { name: /Quay lại/ }).click();
  await expect(page).toHaveURL(filtered);
  await expect(page.getByLabel("Lớp", { exact: true })).toHaveValue(klass.id);
});

test("TM-02 — làm việc ngay tại trang buổi và giữ dấu giáo án theo thiết bị", async ({
  page,
}) => {
  await createPlan();
  const document = await m04Document(owner, {
    workspaceId: teacher.workspaceId,
    teacherId: teacher.userId,
    name: `Tài liệu ${suffix}`,
  });
  await signIn(page);
  await openLesson(page);
  await mark(page, names[0]!, "Đi muộn");
  const feedbackButton = page.getByRole("button", {
    name: `Nhận xét cho ${names[0]}`,
  });
  await feedbackButton.click();
  await expect(page).toHaveURL(new RegExp(`hv=${members[0]}$`));
  const sheet = page.getByRole("dialog", { name: "Nhận xét", exact: true });
  await sheet.getByRole("radio", { name: "Ổn", exact: true }).click();
  await sheet.getByLabel("Lời nhắn của bạn").fill("Luyện thêm phát âm.");
  await expect
    .poll(
      async () =>
        (
          await owner.lessonFeedback.findFirst({
            where: { lessonId: lesson.id, membershipId: members[0] },
          })
        )?.message,
    )
    .toBe("Luyện thêm phát âm.");
  await page.goBack();
  await expect(sheet).toBeHidden();
  await expect(feedbackButton).toBeFocused();

  const plan = await selectSection(page, "plan", "Giáo án");
  const first = plan.getByRole("checkbox", { name: "Hoàn thành bước 1" });
  await expect(plan.getByText("Bước tiếp theo")).toBeVisible();
  await first.check();
  await page.reload();
  await selectSection(page, "plan", "Giáo án");
  await expect(first).toBeChecked();
  await plan.getByRole("button", { name: "Sửa giáo án" }).click();
  const editor = page.getByRole("dialog", { name: "Sửa giáo án" });
  await editor.getByLabel("Tên bài").fill("Bài học đã sửa");
  await expect
    .poll(
      async () =>
        (await owner.lessonPlan.findUnique({ where: { lessonId: lesson.id } }))
          ?.title,
    )
    .toBe("Bài học đã sửa");
  await editor.getByRole("button", { name: "Đóng", exact: true }).click();
  await expect(plan.getByText("Bài học đã sửa")).toBeVisible();
  await expect(first).toBeChecked();
  await owner.lessonPlan.update({
    where: { lessonId: lesson.id },
    data: {
      steps: [{ ...steps[0], title: "Khởi động mới" }, steps[1]!],
      version: { increment: 1 },
    },
  });
  await page.reload();
  await selectSection(page, "plan", "Giáo án");
  await expect(first).not.toBeChecked();

  const materials = await selectSection(page, "materials", "Tài liệu");
  await materials.getByRole("button", { name: "Thêm tài liệu" }).click();
  await page.getByRole("menuitem", { name: "Chọn từ kho tài liệu" }).click();
  const picker = page
    .getByRole("dialog")
    .filter({ hasText: document.document.name });
  await picker
    .getByRole("button", { name: new RegExp(document.document.name) })
    .click();
  await picker.getByRole("button", { name: "Chọn 1 tài liệu" }).click();
  await page.getByRole("button", { name: "Chia sẻ và gắn vào buổi" }).click();
  await expect(
    materials.getByRole("link", { name: document.document.name }),
  ).toBeVisible();
  await materials.getByRole("button", { name: "Viết ghi chú" }).click();
  await materials.getByLabel("Ghi chú riêng").fill("Chuẩn bị bài tiếp theo.");
  await materials.getByRole("button", { name: "Lưu ghi chú" }).click();
  await expect(page.getByText("Đã lưu ghi chú")).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`${lessonHref(lesson.id)}$`));
});

test("TM-03 — điểm danh và nhận xét dùng chung dữ liệu với tab lớp", async ({
  page,
}) => {
  await signIn(page);
  await openLesson(page);
  await mark(page, names[0]!, "Đi muộn");
  const classUrl = `/giaovien/lop-hoc/${klass.id}`;
  await page.goto(`${classUrl}?tab=diem-danh&buoi=${lesson.id}`);
  const first = page.getByRole("radiogroup").first();
  await expect(first.getByRole("radio", { name: "Đi muộn" })).toBeChecked();
  const saved = page.waitForResponse(
    (res) =>
      res.url().endsWith(`/lessons/${lesson.id}/attendance/draft`) && res.ok(),
  );
  await first.getByRole("radio", { name: "Vắng có phép", exact: true }).click();
  await saved;

  await page.goto(
    `${classUrl}?tab=nhan-xet&buoi=${lesson.id}&hv=${members[0]}`,
  );
  await page.getByRole("radio", { name: "Ổn", exact: true }).click();
  await page.getByLabel("Lời nhắn của bạn").fill("Nhận xét từ trang lớp.");
  await expect
    .poll(
      async () =>
        (
          await owner.lessonFeedback.findFirst({
            where: {
              lessonId: lesson.id,
              membershipId: members[0],
            },
          })
        )?.message,
    )
    .toBe("Nhận xét từ trang lớp.");
  await openLesson(page);
  await expect(
    markGroup(page).getByRole("radio", { name: "Vắng có phép" }),
  ).toBeChecked();
  await page.getByRole("button", { name: `Nhận xét cho ${names[0]}` }).click();
  const sheet = page.getByRole("dialog", { name: "Nhận xét", exact: true });
  await expect(sheet.getByLabel("Lời nhắn của bạn")).toHaveValue(
    "Nhận xét từ trang lớp.",
  );
  await sheet.getByLabel("Lời nhắn của bạn").fill("Đã sửa ở trang buổi.");
  await expect
    .poll(
      async () =>
        (
          await owner.lessonFeedback.findFirst({
            where: {
              lessonId: lesson.id,
              membershipId: members[0],
            },
          })
        )?.message,
    )
    .toBe("Đã sửa ở trang buổi.");
  await page.goto(
    `${classUrl}?tab=nhan-xet&buoi=${lesson.id}&hv=${members[0]}`,
  );
  await expect(page.getByLabel("Lời nhắn của bạn")).toHaveValue(
    "Đã sửa ở trang buổi.",
  );
});

test("TM-04 — tới giờ tải lại ma trận và nhận xét, không tải lại trang", async ({
  page,
}) => {
  await signIn(page);
  const future = await createLesson(new Date(Date.now() + 2 * minute));
  await page.clock.install();
  await openLesson(page, future.id);
  await expect(page.getByText(/Điểm danh mở lúc/)).toBeVisible();
  await expect(markGroup(page)).toHaveCount(0);
  await owner.lesson.update({
    where: { id: future.id },
    data: { startsAt: new Date(Date.now() - minute) },
  });
  const [matrix, feedback] = [
    page.waitForResponse((res) => {
      const url = new URL(res.url());
      return (
        url.pathname.endsWith("/attendance/matrix") &&
        url.searchParams.get("lessonId") === future.id &&
        res.ok()
      );
    }),
    page.waitForResponse(
      (res) => res.url().endsWith(`/lessons/${future.id}/feedback`) && res.ok(),
    ),
  ];
  await page.clock.fastForward(3 * minute);
  await Promise.all([matrix, feedback]);
  await expect(markGroup(page)).toBeVisible();
  await page.getByRole("button", { name: `Nhận xét cho ${names[0]}` }).click();
  await expect(
    page.getByRole("radio", { name: "Ổn", exact: true }),
  ).toBeEnabled();
});

test("TM-05 — lỗi từng bước, thử lại và mở lại hộp không ghi trùng", async ({
  page,
}) => {
  await signIn(page);
  await openLesson(page);
  await mark(page, names[0]!, "Đi muộn");
  let failAt: "flush" | "attendance" | "feedback" | "complete" | null = "flush";
  const calls = { attendance: 0, feedback: 0, complete: 0 };
  let changedVersion: number | undefined;
  let completeVersion: number | undefined;
  await page.route(
    (url) => url.pathname.includes(`/lessons/${lesson.id}/`),
    async (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname;
      const fail = () =>
        route.fulfill({
          status: 503,
          json: { error: { code: "INTERNAL_ERROR" } },
        });
      if (
        request.method() === "PUT" &&
        path.endsWith(`/feedback/${members[0]}`) &&
        failAt === "flush"
      )
        return fail();
      if (request.method() !== "POST") return route.continue();
      if (path.endsWith("/attendance")) {
        calls.attendance++;
        if (failAt === "attendance") return fail();
      }
      if (path.endsWith("/feedback/send")) {
        calls.feedback++;
        if (failAt === "feedback") return fail();
        const response = await route.fetch();
        if (response.ok()) {
          changedVersion = (
            await owner.lesson.update({
              where: { id: lesson.id },
              data: { version: { increment: 1 } },
            })
          ).version;
        }
        return route.fulfill({ response });
      }
      if (path.endsWith("/complete")) {
        calls.complete++;
        completeVersion = (
          request.postDataJSON() as { expectedVersion: number }
        ).expectedVersion;
        if (failAt === "complete") return fail();
      }
      return route.continue();
    },
  );

  await page.getByRole("button", { name: `Nhận xét cho ${names[0]}` }).click();
  const sheet = page.getByRole("dialog", { name: "Nhận xét", exact: true });
  await sheet.getByRole("radio", { name: "Ổn", exact: true }).click();
  await sheet.getByRole("button", { name: "Đóng", exact: true }).click();

  const dialog = await finishDialog(page);
  await expect(dialog.getByText("Điểm danh sẽ được lưu")).toBeVisible();
  await expect(
    dialog.getByRole("checkbox", { name: "Gửi 1 nhận xét đã sẵn sàng" }),
  ).toBeChecked();
  await expect(dialog.getByText("1 học viên chưa có nhận xét.")).toBeVisible();
  await dialog
    .getByRole("button", { name: "Kết thúc buổi", exact: true })
    .click();
  await expect(
    dialog.getByText("Không lưu được phần đang nhập. Hãy thử lại."),
  ).toBeVisible();
  expect(calls).toEqual({ attendance: 0, feedback: 0, complete: 0 });

  const retry = dialog.getByRole("button", { name: "Thử lại", exact: true });
  failAt = "attendance";
  await retry.click();
  await expect(
    dialog.getByText("Không lưu được điểm danh. Hãy thử lại."),
  ).toBeVisible();
  failAt = "feedback";
  await retry.click();
  await expect(
    dialog
      .getByRole("listitem")
      .filter({
        hasText: "Gửi nhận xét",
      })
      .getByText("Chưa xong"),
  ).toBeVisible();
  failAt = "complete";
  await retry.click();
  await expect(
    dialog
      .getByRole("listitem")
      .filter({
        hasText: "Đánh dấu đã dạy",
      })
      .getByText("Chưa xong"),
  ).toBeVisible();
  expect(changedVersion).toBeGreaterThan(lesson.version);
  expect(completeVersion).toBe(changedVersion);
  await expect(
    dialog
      .getByRole("listitem")
      .filter({
        hasText: "Gửi nhận xét",
      })
      .getByText("Xong", { exact: true }),
  ).toBeVisible();
  expect(calls).toEqual({ attendance: 2, feedback: 2, complete: 1 });

  await dialog.getByRole("button", { name: "Đóng", exact: true }).click();
  await expect(dialog).toBeHidden();
  failAt = null;
  await finishDialog(page);
  await expect(
    dialog.getByText("Đã lưu điểm danh", { exact: true }),
  ).toBeVisible();
  await expect(
    dialog.getByRole("checkbox", { name: "Gửi 0 nhận xét đã sẵn sàng" }),
  ).toBeDisabled();
  await dialog
    .getByRole("button", { name: "Kết thúc buổi", exact: true })
    .click();
  await expect(dialog).toBeHidden();
  await expect(
    page.getByText("Đã kết thúc buổi học.", { exact: true }),
  ).toHaveCount(1);
  expect(calls).toEqual({ attendance: 2, feedback: 2, complete: 2 });
  const latest = await owner.lesson.findUniqueOrThrow({
    where: { id: lesson.id },
  });
  expect(latest.status).toBe("COMPLETED");
  expect(latest.attendanceVersion).toBe(1);
  expect(
    (
      await owner.lessonFeedback.findFirstOrThrow({
        where: { lessonId: lesson.id, membershipId: members[0] },
      })
    ).sendCount,
  ).toBe(1);
});

test("TM-06 — kết thúc sớm cần lý do, hộp 375 px giữ nút và khóa đóng khi đang chạy", async ({
  page,
}) => {
  const ongoing = await createLesson(new Date(Date.now() - 2 * minute));
  await page.setViewportSize({ width: 375, height: 560 });
  await signIn(page);
  await openLesson(page, ongoing.id);
  const dialog = await finishDialog(page);
  const submit = dialog.getByRole("button", {
    name: "Kết thúc buổi",
    exact: true,
  });
  await expect(submit).toBeDisabled();
  await expect(submit).toBeInViewport();
  const body = dialog.locator("form > div").first();
  await dialog.getByRole("button", { name: "Đã dạy hết nội dung" }).click();
  await expect(dialog.getByLabel("Lý do kết thúc sớm")).toHaveValue(
    "Đã dạy hết nội dung",
  );
  await expect(submit).toBeEnabled();

  let release!: () => void;
  const hold = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(
    `**/api/m03/lessons/${ongoing.id}/complete`,
    async (route) => {
      await hold;
      await route.continue();
    },
  );
  try {
    await submit.click();
    await expect(
      dialog.getByRole("button", { name: "Đóng", exact: true }),
    ).toBeDisabled();
    await expect
      .poll(() =>
        body.evaluate((element) => element.scrollHeight > element.clientHeight),
      )
      .toBe(true);
    await expect(
      dialog.getByRole("button", { name: "Đang thực hiện…", exact: true }),
    ).toBeInViewport();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeVisible();
  } finally {
    release();
  }
  await expect(dialog).toBeHidden();
  const revision = await owner.lessonRevision.findFirstOrThrow({
    where: { lessonId: ongoing.id, kind: "COMPLETED" },
  });
  expect(revision.reason).toBe("Đã dạy hết nội dung");
});

test("TM-07 — hai thiết bị cùng điểm danh, phải xử lý xung đột trước khi kết thúc", async ({
  page,
  browser,
}, info) => {
  await signIn(page);
  const context = await browser.newContext({
    baseURL: info.project.use.baseURL,
    viewport: page.viewportSize(),
    storageState: await page.context().storageState(),
  });
  try {
    const other = await context.newPage();
    await Promise.all([openLesson(page), openLesson(other)]);
    await expect(markGroup(other)).toBeVisible();
    await mark(page, names[0]!, "Đi muộn");
    await mark(other, names[0]!, "Vắng không phép", 409);
    const conflict = other.getByRole("alert").filter({
      has: other.getByRole("button", { name: "Dùng lựa chọn của tôi" }),
    });
    await expect(conflict).toBeVisible();
    const dialog = await finishDialog(other);
    await expect(
      dialog.getByText(/chọn kết quả điểm danh muốn giữ/),
    ).toBeVisible();
    await expect(
      dialog.getByRole("button", { name: "Kết thúc buổi", exact: true }),
    ).toBeDisabled();
    await dialog.getByRole("button", { name: "Đóng", exact: true }).click();
    await conflict
      .getByRole("button", { name: "Dùng lựa chọn của tôi" })
      .click();
    await expect(conflict).toBeHidden();
    await finishDialog(other);
    await expect(
      dialog.getByRole("button", { name: "Kết thúc buổi", exact: true }),
    ).toBeEnabled();
  } finally {
    await context.close();
  }
});

test("TM-08 — quyền thao tác theo trạng thái buổi và lớp", async ({ page }) => {
  const now = Date.now();
  const draft = await createLesson(
    new Date(now + 7 * 24 * 60 * minute),
    "DRAFT",
  );
  const future = await createLesson(new Date(now + 60 * minute));
  const ongoing = await createLesson(new Date(now - 5 * minute));
  const completed = await createLesson(
    new Date(now - 300 * minute),
    "COMPLETED",
  );
  const cancelled = await createLesson(
    new Date(now - 420 * minute),
    "CANCELLED",
  );
  await signIn(page);

  await openLesson(page, draft.id);
  await expect(
    page.getByText(/danh sách học viên sẽ hiện sau khi công bố/i),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Công bố", exact: true }),
  ).toBeVisible();
  await openLesson(page, future.id);
  await expect(page.getByText(/Điểm danh mở lúc/)).toBeVisible();
  await expect(markGroup(page)).toHaveCount(0);
  for (const active of [ongoing, lesson]) {
    await openLesson(page, active.id);
    await expect(markGroup(page)).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Kết thúc buổi", exact: true }),
    ).toBeVisible();
  }
  await page.getByRole("button", { name: /Thao tác cho buổi/ }).click();
  await page
    .getByRole("menuitem", { name: "Đánh dấu đã dạy", exact: true })
    .click();
  await expect(
    page.getByRole("dialog", { name: /Hoàn thành buổi/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("alertdialog", { name: "Kết thúc buổi" }),
  ).toHaveCount(0);
  await page.keyboard.press("Escape");

  await openLesson(page, completed.id);
  await expect(page.getByText("Đã hoàn thành", { exact: true })).toBeVisible();
  await expect(markGroup(page)).toBeVisible();
  await openLesson(page, cancelled.id);
  await expect(page.getByText("Thử nghiệm", { exact: true })).toBeVisible();
  await expect(markGroup(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Tạo buổi bù" })).toBeVisible();

  await owner.classroom.update({
    where: { id: klass.id },
    data: { status: "COMPLETED", completedAt: new Date() },
  });
  await openLesson(page);
  await expect(markGroup(page)).toBeVisible();
  const plan = await selectSection(page, "plan", "Giáo án");
  await expect(plan.getByText("Buổi này không có giáo án.")).toBeVisible();
  await expect(plan.getByRole("button", { name: "Soạn giáo án" })).toHaveCount(
    0,
  );
  await owner.classroom.update({
    where: { id: klass.id },
    data: { status: "ARCHIVED" },
  });
  await openLesson(page);
  await expect(page.getByText("Chỉ xem", { exact: true })).toBeVisible();
  await expect(markGroup(page)).toHaveCount(0);
});

test("chỉ báo mất kết nối khi không tới được máy chủ", async ({ page }) => {
  await signIn(page);
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "onLine", { get: () => false }),
  );
  const probe = page.waitForResponse(/\/health\/live$/);
  await openLesson(page);
  await probe;
  const notice = page.getByRole("status").filter({ hasText: "Mất kết nối" });
  await expect(markGroup(page)).toBeVisible();
  await expect(notice).toHaveCount(0);
  await page.context().setOffline(true);
  await expect(notice).toBeVisible({ timeout: 20_000 });
  await page.context().setOffline(false);
  await expect(notice).toHaveCount(0, { timeout: 20_000 });
});

async function audit(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(
    results.violations
      .filter((v) => v.impact === "serious" || v.impact === "critical")
      .map((v) => ({ id: v.id, nodes: v.nodes.map((node) => node.html) })),
  ).toEqual([]);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true);
}

test("TM-09 — bố cục và a11y ở bốn độ rộng, ba ngôn ngữ, hai giao diện", async ({
  page,
}, info) => {
  test.skip(
    info.project.name !== "desktop",
    "Đổi kích thước và chế độ mô phỏng trong cùng kịch bản",
  );
  test.setTimeout(240_000);
  await createPlan();
  const name = `Học viên ${"Tên dài ".repeat(11)}`.trim();
  await owner.user.updateMany({
    where: { id: studentUserId },
    data: { name },
  });
  await signIn(page);
  const baseURL = info.project.use.baseURL!;
  const locales = ["vi", "en", "zh-CN"] as const;
  const finishLabel = {
    vi: "Kết thúc buổi",
    en: "End lesson",
    "zh-CN": "结束课次",
  };
  for (const [index, width] of [375, 768, 1280, 1440].entries()) {
    await page.setViewportSize({ width, height: 812 });
    for (const [themeIndex, theme] of (["light", "dark"] as const).entries()) {
      const locale = locales[(index + themeIndex) % locales.length]!;
      await page.context().addCookies([
        { name: "locale", value: locale, url: baseURL },
        { name: "theme", value: theme, url: baseURL },
      ]);
      await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
      await openLesson(page);
      await expect(page.getByText(name, { exact: true })).toBeVisible();
      await audit(page);
      const action = finishLabel[locale];
      await page.getByRole("button", { name: action, exact: true }).click();
      const dialog = page.getByRole("alertdialog", { name: action });
      await expect(
        dialog.getByRole("button", { name: action, exact: true }),
      ).toBeInViewport();
      await audit(page);
    }
  }
});

test("TM-12 — máy khác sửa nhận xét sau khi mở hộp: dừng, cho xem bản mới rồi mới gửi", async ({
  page,
}) => {
  const feedback = await owner.lessonFeedback.create({
    data: {
      workspaceId: teacher.workspaceId,
      lessonId: lesson.id,
      membershipId: members[0]!,
      createdById: teacher.userId,
      rating: "OK",
      message: "Bản đã xem",
    },
  });
  await signIn(page);
  await openLesson(page);
  const dialog = await finishDialog(page);
  const submit = dialog.getByRole("button", {
    name: "Kết thúc buổi",
    exact: true,
  });
  await expect(submit).toBeEnabled();
  await page.waitForLoadState("networkidle");
  await owner.lessonFeedback.update({
    where: { id: feedback.id },
    data: {
      rating: "NEEDS_EFFORT",
      message: "Bản sửa ở máy khác",
      version: { increment: 1 },
    },
  });
  await submit.click();
  const review = dialog
    .getByRole("alert")
    .filter({ hasText: "Có thay đổi từ nơi khác" });
  await expect(review).toBeVisible();
  await expect(review).toBeFocused();
  await expect(review).toContainText(names[0]!);
  await expect(review).toContainText("Bản sửa ở máy khác");
  const before = await owner.lesson.findUniqueOrThrow({
    where: { id: lesson.id },
  });
  expect(before.status).toBe("SCHEDULED");
  expect(before.attendanceVersion).toBe(0);
  expect(
    (
      await owner.lessonFeedback.findUniqueOrThrow({
        where: { id: feedback.id },
      })
    ).sentAt,
  ).toBeNull();

  await dialog
    .getByRole("button", { name: "Đã xem, kết thúc buổi", exact: true })
    .click();
  await expect(dialog).toBeHidden();
  const sent = await owner.lessonFeedback.findUniqueOrThrow({
    where: { id: feedback.id },
  });
  expect(sent.sentMessage).toBe("Bản sửa ở máy khác");
  expect(sent.sendCount).toBe(1);
});

test("TM-13 — kết thúc khi chưa điểm danh: báo rõ ở Lịch học và menu trang buổi", async ({
  page,
}) => {
  await signIn(page);
  const complete = async () => {
    await page
      .getByRole("button", { name: `Thao tác cho buổi ${lesson.code}` })
      .click();
    await page
      .getByRole("menuitem", { name: "Đánh dấu đã dạy", exact: true })
      .click();
    const dialog = page.getByRole("dialog", { name: /Hoàn thành buổi/ });
    await expect(dialog).toBeVisible();
    return dialog;
  };
  const tab = `/giaovien/lop-hoc/${klass.id}?tab=lich-hoc`;
  const openSchedule = async () => {
    await page.goto(tab);
    await page.getByRole("tab", { name: /^Đã qua/ }).click();
  };

  await openSchedule();
  let dialog = await complete();
  await expect(dialog.getByText("Buổi này chưa điểm danh")).toBeVisible();
  await dialog.getByRole("link", { name: "Điểm danh", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(lessonHref(lesson.id)));
  await expect(markGroup(page)).toBeVisible();

  // Trong trang buổi: đóng hộp và đưa về phần điểm danh, không chuyển trang.
  await selectSection(page, "plan", "Giáo án");
  dialog = await complete();
  await dialog.getByRole("button", { name: "Điểm danh", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(markGroup(page)).toBeVisible();

  // Không kiểm tra được thì nói thẳng, không coi là đã điểm danh.
  await openSchedule();
  await page.route("**/attendance/matrix?**", (route) =>
    route.fulfill({ status: 403, json: { error: { code: "FORBIDDEN" } } }),
  );
  dialog = await complete();
  await expect(dialog.getByText(/Chưa kiểm tra được buổi này/)).toBeVisible();
  await page.unroute("**/attendance/matrix?**");
  await dialog.getByRole("button", { name: "Thử lại", exact: true }).click();
  await expect(dialog.getByText("Buổi này chưa điểm danh")).toBeVisible();

  // Vẫn kết thúc được; không tự lưu điểm danh hộ giáo viên.
  await dialog
    .getByRole("button", { name: "Vẫn kết thúc", exact: true })
    .click();
  await expect(dialog).toBeHidden();
  await expect
    .poll(async () => {
      const row = await owner.lesson.findUniqueOrThrow({
        where: { id: lesson.id },
      });
      return [row.status, row.attendanceVersion];
    })
    .toEqual(["COMPLETED", 0]);
});
