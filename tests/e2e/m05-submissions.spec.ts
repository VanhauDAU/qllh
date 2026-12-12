import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect as baseExpect, test, type Page } from "@playwright/test";
import { activateStudent } from "@qllh/backend/m02";
import {
  hashToken,
  issueClassInvitations,
  m02TokenLink,
  processUploadedObject,
} from "@qllh/services";
import {
  activeTeacher,
  fixtureIds,
  owner,
  resetLoopbackSignInLimit,
} from "../support/m01-fixtures";
import { m03Class } from "../support/m03-fixtures";
import { m05Assignment } from "../support/m05-fixtures";
import { cleanupSubmissionFixture } from "../support/m05-submissions-fixture";

const expect = baseExpect.configure({ timeout: 20_000 });

const suffix = randomUUID().slice(0, 8);
const ids = fixtureIds(suffix);
const email = ids.email("m05-student");
const password = `Student-M05-${suffix}!`;
const timezone = "Asia/Ho_Chi_Minh";
const screenshotRoot = "tests/e2e/screenshots/m05-submissions";
const pdf = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");
const longTitle =
  "Luyện đọc và viết · 阅读理解与书面表达训练 · Đọc truyện, tìm chi tiết rồi viết lại bằng lời của em";
const longName =
  "汉语阅读理解练习_请认真阅读并用自己的语言概括全文_课堂作业附件";
const longPrompt = Array.from(
  { length: 35 },
  (_, i) =>
    `Phần ${i + 1}. Đọc đoạn hội thoại, tìm từ khóa và viết một câu bằng tiếng Trung. 请阅读练习并写下你的答案。`,
).join("\n\n");

let teacher: { userId: string; workspaceId: string };
let classId: string;
let membershipId: string;
let teacherPassword: string;

test.beforeAll(async () => {
  teacherPassword = `Teacher-M05-${suffix}!`;
  teacher = await activeTeacher(suffix, "m05-teacher", teacherPassword);
  const classroom = await m03Class(owner, {
    workspaceId: teacher.workspaceId,
    teacherId: teacher.userId,
    tag: suffix,
  });
  classId = classroom.id;
  await issueClassInvitations(
    {
      id: teacher.userId,
      role: "TEACHER",
      requestId: ids.requestId,
    },
    classId,
    { recipients: [{ email, name: "Học viên bài tập" }] },
  );
  const invite = await owner.invitation.findFirstOrThrow({
    where: { workspaceId: teacher.workspaceId, emailNormalized: email },
  });
  const token = new URL(
    m02TokenLink("m02.invitation.issued", invite.id, invite.tokenVersion)!,
  ).searchParams.get("token")!;
  await owner.invitation.update({
    where: { id: invite.id },
    data: {
      tokenHash: hashToken(token),
      lastSentAt: new Date(),
      deliveryStatus: "SENT",
    },
  });
  const activated = await activateStudent(
    {
      token,
      name: "Học viên bài tập",
      phoneE164: `+847${Date.now().toString().slice(-8)}`,
      password,
      locale: "vi",
      timezone,
    },
    new Headers(),
  );
  expect(activated.enrolled).toBe(true);
  membershipId = (
    await owner.membership.findFirstOrThrow({
      where: { classId, student: { user: { email } } },
    })
  ).id;
});

test.afterAll(async () => {
  await cleanupSubmissionFixture(suffix, teacher?.workspaceId);
  await owner.$disconnect();
});

function assignment(options: Partial<Parameters<typeof m05Assignment>[1]>) {
  return m05Assignment(owner, {
    workspaceId: teacher.workspaceId,
    teacherId: teacher.userId,
    classId,
    membershipIds: [membershipId],
    ...options,
  });
}

async function signIn(page: Page) {
  await resetLoopbackSignInLimit();
  await page.goto("/hocvien");
  await page.getByRole("textbox", { name: "Email" }).fill(email);
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Đăng nhập", exact: true }),
  ).toHaveCount(0, { timeout: 30_000 });
}

async function checkLayout(page: Page) {
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter(
          (animation) =>
            animation.effect?.getComputedTiming().iterations !== Infinity,
        )
        .map((animation) => animation.finished.catch(() => undefined)),
    ),
  );

  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true);
  const report = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(
    report.violations
      .filter((rule) => rule.impact === "serious" || rule.impact === "critical")
      .map((rule) => ({
        id: rule.id,
        elements: rule.nodes.map((node) => [node.target, node.failureSummary]),
      })),
  ).toEqual([]);
}

async function verifyUploadedFiles(page: Page) {
  // Gọi đúng hàm xác minh cho từng tệp của fixture, khi upload đã được hoàn tất.
  await page.route(
    /\/api\/m05\/me\/uploads\/[^/]+\/complete$/,
    async (route) => {
      const response = await route.fetch();
      if (response.ok()) {
        const assetId = new URL(route.request().url()).pathname
          .split("/")
          .at(-2)!;
        await processUploadedObject({
          assetId,
          workspaceId: teacher.workspaceId,
          requestId: ids.requestId,
        });
      }
      await route.fulfill({ response });
    },
  );
}

test("học viên làm nháp, tải tệp RustFS, nộp và thay bài", async ({
  page,
}, info) => {
  test.setTimeout(120_000);
  const title = `Bài viết cuối buổi ${info.project.name}`;
  const { assignment: task } = await assignment({
    title,
    body: longPrompt,
    dueAt: null,
  });
  await verifyUploadedFiles(page);
  await signIn(page);
  await page.goto("/hocvien/bai-tap");
  await expect(page.getByRole("button", { name: /Cần làm/ })).toBeVisible();
  await expect(
    page.getByRole("link", { name: new RegExp(title) }),
  ).toContainText("Không giới hạn thời gian");
  await page.goto(`/hocvien/lop-hoc/${membershipId}?tab=bai-tap`);
  await page.getByRole("link", { name: new RegExp(title) }).click();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  const work = page.getByRole("textbox", { name: "Bài làm", exact: true });
  await expect(work).toBeVisible();
  if (info.project.name === "mobile") {
    const bounds = await page
      .getByRole("button", { name: "Nộp bài", exact: true })
      .boundingBox();
    const height = await page.evaluate(() => innerHeight);
    expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(height - 50);
  }
  await expect(
    page.getByRole("button", { name: "Nộp bài", exact: true }),
  ).toBeDisabled();
  await expect(page.getByText("Chưa có nội dung để nộp.")).toBeVisible();
  await work.fill("这是我的作业。\nDòng thứ hai.");
  await expect(page.getByRole("status").getByText(/Đã lưu nháp/)).toBeVisible();
  await page.reload();
  await expect(work).toHaveValue("这是我的作业。\nDòng thứ hai.");
  await page.locator('input[type="file"]').setInputFiles({
    name: `${longName}.pdf`,
    mimeType: "application/pdf",
    buffer: pdf,
  });
  const uploaded = page
    .getByRole("button", { name: new RegExp(longName) })
    .filter({ hasText: ".pdf" })
    .first();
  await expect(uploaded).toBeVisible({ timeout: 30_000 });
  // PDF mở ngay trong trang: route tệp M05 cho phép khung cùng nguồn.
  const served = page.waitForResponse((response) =>
    /\/api\/m05\/me\/files\//.test(response.url()),
  );
  await uploaded.click();
  const headers = (await served).headers();
  expect(headers["x-frame-options"]).toBe("SAMEORIGIN");
  expect(headers["content-security-policy"]).toContain(
    "frame-ancestors 'self'",
  );
  const preview = page.getByRole("dialog");
  await expect(preview.locator("iframe")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(preview).toHaveCount(0);
  const submit = page.getByRole("button", { name: "Nộp bài", exact: true });
  await expect(submit).toBeEnabled();
  await submit.click();
  const confirm = page.getByRole("dialog");
  await expect(confirm.getByText(/Dự kiến nộp lúc/)).toBeVisible();
  await confirm.getByRole("button", { name: "Nộp bài", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Bạn đã nộp bài!" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Lịch sử nộp bài" }),
  ).toBeVisible();
  await checkLayout(page);
  await page
    .getByRole("heading", { name: "Bạn đã nộp bài!" })
    .locator("xpath=ancestor::section")
    .first()
    .screenshot({
      path: `${screenshotRoot}/success-${info.project.name}.png`,
    });

  await page.getByRole("button", { name: "Thay bài nộp", exact: true }).click();
  await expect(work).toHaveValue("这是我的作业。\nDòng thứ hai.");
  await work.fill("Mình sửa câu cuối của bài.");
  await page.getByRole("button", { name: "Thay bài nộp", exact: true }).click();
  await confirm
    .getByRole("button", { name: "Thay bài nộp", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Bạn đã nộp bài!" }),
  ).toBeVisible();
  await expect
    .poll(
      async () =>
        await owner.submissionAttempt.count({
          where: {
            submission: { target: { assignmentId: task.id } },
            state: "SUPERSEDED",
          },
        }),
    )
    .toBe(1);
  await expect(page.getByText(/Lần nộp 2/)).toBeVisible();
});

test("ảnh trình duyệt ở 375, 768 và 1280 px với đề dài và năm tệp", async ({
  page,
}, info) => {
  test.skip(
    info.project.name !== "desktop",
    "Ma trận kích thước được chạy trong một trình duyệt.",
  );
  test.setTimeout(240_000);
  const task = await assignment({
    title: longTitle,
    body: longPrompt,
    dueAt: new Date(Date.now() + 3 * 3_600_000),
  });
  await verifyUploadedFiles(page);
  await signIn(page);
  const path = `/hocvien/bai-tap/${task.assignment.id}`;
  await page.goto(path);
  await expect(page.getByRole("button", { name: "Xem đầy đủ" })).toBeVisible();
  await page.getByRole("button", { name: "Xem đầy đủ" }).click();
  await expect(page.getByText(/Phần 35\./)).toBeVisible();
  await page.getByRole("button", { name: "Thu gọn", exact: true }).click();
  await page.locator('input[type="file"]').setInputFiles(
    Array.from({ length: 5 }, (_, i) => ({
      name: `${longName}_${i + 1}.pdf`,
      mimeType: "application/pdf",
      buffer: pdf,
    })),
  );
  await expect
    .poll(
      async () =>
        await owner.submissionFile.count({
          where: {
            asset: { status: "READY" },
            attempt: {
              submission: { target: { assignmentId: task.assignment.id } },
            },
          },
        }),
      { timeout: 45_000 },
    )
    .toBe(5);
  await expect(page.getByText(/5\/5 tệp/)).toBeVisible();

  for (const [locale, theme] of [
    ["vi", "light"],
    ["zh-CN", "dark"],
  ] as const) {
    await page.context().addCookies([
      { name: "locale", value: locale, url: info.project.use.baseURL! },
      { name: "theme", value: theme, url: info.project.use.baseURL! },
    ]);
    await page.emulateMedia({ colorScheme: theme });
    for (const width of [375, 768, 1280]) {
      await page.setViewportSize({ width, height: width === 375 ? 812 : 960 });
      await page.goto("/hocvien/bai-tap");
      await expect(
        page.getByRole("link", { name: new RegExp(longTitle) }),
      ).toBeVisible();
      await checkLayout(page);
      await page.screenshot({
        path: `${screenshotRoot}/list-${width}-${locale}-${theme}.png`,
        fullPage: true,
      });
      await page.goto(path);
      await expect(
        page.getByRole("heading", { name: longTitle }),
      ).toBeVisible();
      const file = page
        .getByRole("button", { name: new RegExp(`${longName}_5`) })
        .first();
      await expect(file).toBeVisible();
      expect(
        await file
          .locator("span")
          .first()
          .evaluate(
            (name) =>
              name.clientWidth > 0 && name.scrollWidth <= name.clientWidth + 1,
          ),
      ).toBe(true);
      await checkLayout(page);
      await page.screenshot({
        path: `${screenshotRoot}/detail-${width}-${locale}-${theme}.png`,
        fullPage: true,
      });
    }
  }
});

test("ghi âm bằng MediaRecorder, nghe lại và đính kèm tệp", async ({
  page,
}, info) => {
  test.setTimeout(100_000);
  const { assignment: task } = await assignment({
    title: "Luyện nói",
    forms: ["FILE"],
  });
  await page.addInitScript(() => {
    if (!navigator.mediaDevices) return;
    // Thay đầu vào micro bằng âm thử ngắn. Trình duyệt vẫn mã hóa MediaRecorder thật.
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
      value: async () => {
        const context = new AudioContext();
        await context.resume();
        const destination = context.createMediaStreamDestination();
        const tone = context.createOscillator();
        const volume = context.createGain();
        volume.gain.value = 0.08;
        tone.connect(volume).connect(destination);
        tone.start();
        tone.stop(context.currentTime + 2);
        return destination.stream;
      },
    });
  });
  await verifyUploadedFiles(page);
  await signIn(page);
  await page.goto(`/hocvien/bai-tap/${task.id}`);
  await page.getByRole("button", { name: "Ghi âm", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Bắt đầu ghi" }).click();
  await expect(dialog.getByText("00:01", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Dừng ghi" }).click();
  const accept = dialog.getByRole("button", { name: "Dùng bản này" });
  await expect(accept).toBeDisabled();
  await dialog
    .locator("audio")
    .evaluate((audio: HTMLAudioElement) => audio.play());
  await expect(accept).toBeEnabled();
  await checkLayout(page);
  await dialog.screenshot({
    path: `${screenshotRoot}/recording-${info.project.name}.png`,
  });
  await accept.click();
  await expect(dialog).toHaveCount(0, { timeout: 35_000 });
  await expect(
    page.getByRole("button", { name: /Bản ghi âm\.(m4a|ogg|webm)/ }).first(),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Nộp bài", exact: true }),
  ).toBeEnabled();
});
