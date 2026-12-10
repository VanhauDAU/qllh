import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { activateStudent } from "@qllh/backend/m02";
import {
  createJournal,
  saveJournalDraft,
  publishJournal,
  saveJournalPrivateNote,
  issueClassInvitations,
  hashToken,
  m02TokenLink,
} from "@qllh/services";
import {
  activeTeacher,
  cleanupFixtures,
  fixtureIds,
  owner,
  resetLoopbackSignInLimit,
} from "../support/m01-fixtures";
import { m03Class, m03Lesson } from "../support/m03-fixtures";

const suffix = randomUUID().slice(0, 8);
const ids = fixtureIds(suffix);
const password = `Nhatky-${suffix}-A!`;
const studentPassword = `Hocvien-${suffix}-B!`;
const studentEmail = ids.email("journal-student");
let teacher: { userId: string; workspaceId: string };
let journalId = "";
let classId = "";
let membershipId = "";

async function signIn(page: Page) {
  await resetLoopbackSignInLimit();
  await page.goto("/giaovien");
  await page
    .getByRole("textbox", { name: "Email" })
    .fill(ids.email("journal-ui"));
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Đăng nhập", exact: true }),
  ).toHaveCount(0);
}

async function audit(page: Page) {
  const report = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(
    report.violations
      .filter((v) => v.impact === "serious" || v.impact === "critical")
      .map((v) => ({ id: v.id, targets: v.nodes.map((n) => n.target) })),
  ).toEqual([]);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true);
}

test.beforeAll(async () => {
  teacher = await activeTeacher(suffix, "journal-ui", password);
  const classroom = await m03Class(owner, {
    workspaceId: teacher.workspaceId,
    teacherId: teacher.userId,
    tag: suffix,
  });
  classId = classroom.id;
  const lesson = await m03Lesson(owner, {
    workspaceId: teacher.workspaceId,
    classId,
    teacherId: teacher.userId,
    startsAt: new Date("2026-01-02T12:00:00Z"),
    status: "COMPLETED",
  });
  const actor = {
    id: teacher.userId,
    role: "TEACHER" as const,
    requestId: ids.requestId,
  };
  journalId = (await createJournal(actor, lesson.id)).id;
  await saveJournalDraft(actor, journalId, {
    expectedVersion: 0,
    draft: {
      title: "Bài học 你好",
      summary: "Chào hỏi bằng tiếng Trung",
      objectives: "Nói lời chào",
      body: {
        type: "doc",
        content: [
          { type: "paragraph", content: [{ type: "text", text: "你好！" }] },
        ],
      },
      keyPoints: "Phát âm rõ",
      review: "Luyện lại ở nhà",
      vocabulary: [
        { key: "hello", hanzi: "你好", pinyin: "nǐ hǎo", meaning: "xin chào" },
      ],
      grammar: [
        {
          key: "greeting",
          title: "Câu chào",
          structure: "你好",
          explanation: "Dùng để chào.",
          examples: [{ text: "你好！", meaning: "Xin chào!" }],
        },
      ],
    },
  });
  const publishedLesson = await m03Lesson(owner, {
    workspaceId: teacher.workspaceId,
    classId,
    teacherId: teacher.userId,
    startsAt: new Date("2026-01-03T12:00:00Z"),
    status: "COMPLETED",
  });
  const published = await createJournal(actor, publishedLesson.id);
  await saveJournalDraft(actor, published.id, {
    expectedVersion: 0,
    draft: {
      title: "Nhật ký đã đăng 你好",
      summary: "Ôn từ mới nǐ hǎo",
      objectives: null,
      body: {
        type: "doc",
        content: [
          { type: "paragraph", content: [{ type: "text", text: "你好！" }] },
        ],
      },
      keyPoints: null,
      review: null,
      vocabulary: [
        { key: "nihao", hanzi: "你好", pinyin: "nǐ hǎo", meaning: "xin chào" },
      ],
      grammar: [],
    },
  });
  await saveJournalPrivateNote(actor, published.id, {
    expectedVersion: 0,
    evaluation: "Chỉ giáo viên xem",
    objectiveStatus: "DONE",
  });
  await publishJournal(actor, published.id, {
    expectedVersion: 0,
    notify: false,
  });
  const issued = await issueClassInvitations(actor, classId, {
    recipients: [{ email: studentEmail, name: "Học viên nhật ký" }],
  });
  expect(issued.results[0]?.outcome).toBe("ISSUED");
  const invitation = await owner.invitation.findFirstOrThrow({
    where: {
      workspaceId: teacher.workspaceId,
      emailNormalized: studentEmail,
    },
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
      name: "Học viên nhật ký",
      phoneE164: `+846${Date.now().toString().slice(-8)}`,
      password: studentPassword,
      locale: "vi",
      timezone: "Asia/Ho_Chi_Minh",
    },
    new Headers(),
  );
  membershipId = (
    await owner.membership.findFirstOrThrow({
      where: { classId, student: { user: { email: studentEmail } } },
    })
  ).id;
});
test.afterAll(async () => {
  await cleanupFixtures(suffix);
  await owner.$disconnect();
});

test("danh sách và trang soạn Nhật ký: mobile, theme, locale, axe", async ({
  page,
}, info) => {
  test.setTimeout(180_000);
  if (info.project.name === "mobile")
    await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const baseURL = info.project.use.baseURL ?? "http://localhost:3100";
  for (const [locale, theme] of [
    ["vi", "light"],
    ["en", "system"],
    ["zh-CN", "dark"],
  ] as const) {
    await page.context().addCookies([
      { name: "locale", value: locale, url: baseURL },
      { name: "theme", value: theme, url: baseURL },
    ]);
    await page.emulateMedia({
      colorScheme: theme === "system" ? "dark" : theme,
    });
    await page.goto("/giaovien/nhat-ky");
    await expect(
      page.getByRole("heading", {
        name:
          locale === "vi"
            ? "Nhật ký buổi học"
            : locale === "en"
              ? "Lesson journals"
              : "课堂日志",
      }),
    ).toBeVisible();
    await expect(page.getByText("Bài học 你好")).toBeVisible();
    await audit(page);
    await page.screenshot({
      path: `tests/e2e/screenshots/m04-journal-${info.project.name}-${locale}-${theme}-list.png`,
      fullPage: true,
    });
    await page.goto(`/giaovien/nhat-ky/${journalId}`);
    await expect(
      page.getByRole("heading", { name: "Bài học 你好" }).first(),
    ).toBeVisible();
    await expect(
      page
        .getByRole("button", {
          name:
            locale === "vi"
              ? "Đăng nhật ký"
              : locale === "en"
                ? "Publish journal"
                : "发布日志",
        })
        .filter({ visible: true })
        .first(),
    ).toBeVisible();
    await audit(page);
    await page.screenshot({
      path: `tests/e2e/screenshots/m04-journal-${info.project.name}-${locale}-${theme}-editor.png`,
      fullPage: true,
    });
    if (locale !== "en")
      for (const section of ["tu-vung", "ngu-phap", "ghi-chu"] as const) {
        await page.goto(`/giaovien/nhat-ky/${journalId}?tab=${section}`);
        await audit(page);
        await page.screenshot({
          path: `tests/e2e/screenshots/m04-journal-${info.project.name}-${locale}-${theme}-${section}.png`,
          fullPage: true,
        });
      }
  }
  await page.goto(`/giaovien/lop-hoc/${classId}?tab=nhat-ky`);
  await expect(page.getByText("Bài học 你好", { exact: true })).toBeVisible();
});

test("học viên chỉ thấy nhật ký đã đăng, tìm Pinyin và không lộ ghi chú riêng", async ({
  page,
}, info) => {
  test.setTimeout(120_000);
  if (info.project.name === "mobile")
    await page.setViewportSize({ width: 390, height: 844 });
  await resetLoopbackSignInLimit();
  await page.goto("/hocvien");
  await page.getByRole("textbox", { name: "Email" }).fill(studentEmail);
  await page.locator('input[name="password"]').fill(studentPassword);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Đăng nhập", exact: true }),
  ).toHaveCount(0);
  const baseURL = info.project.use.baseURL ?? "http://localhost:3100";
  for (const [locale, theme] of [
    ["vi", "light"],
    ["en", "system"],
    ["zh-CN", "dark"],
  ] as const) {
    await page.context().addCookies([
      { name: "locale", value: locale, url: baseURL },
      { name: "theme", value: theme, url: baseURL },
    ]);
    await page.emulateMedia({
      colorScheme: theme === "system" ? "dark" : theme,
    });
    await page.goto(`/hocvien/lop-hoc/${membershipId}?tab=nhat-ky`);
    await expect(
      page.getByText("Nhật ký đã đăng 你好", { exact: true }),
    ).toBeVisible();
    await expect(page.getByText("Bài học 你好", { exact: true })).toHaveCount(
      0,
    );
    await expect(page.getByText("Chỉ giáo viên xem")).toHaveCount(0);
    await page
      .getByPlaceholder(
        locale === "vi"
          ? "Tìm buổi, lớp hoặc nhật ký"
          : locale === "en"
            ? "Search lessons, classes or journals"
            : "搜索课时、班级或日志",
      )
      .fill("ni hao");
    await expect(
      page.getByText("Nhật ký đã đăng 你好", { exact: true }),
    ).toBeVisible();
    await page
      .getByRole("button", {
        name:
          locale === "vi"
            ? "Xem nội dung"
            : locale === "en"
              ? "Read journal"
              : "阅读日志",
      })
      .click();
    await expect(page.getByText("xin chào")).toBeVisible();
    await audit(page);
    await page.screenshot({
      path: `tests/e2e/screenshots/m04-journal-${info.project.name}-${locale}-${theme}-student.png`,
      fullPage: true,
    });
    await page.emulateMedia({ media: "print" });
    await expect(page.locator("[data-journal-print]")).toBeVisible();
    await expect(page.getByText("Chỉ giáo viên xem")).toHaveCount(0);
    await page.emulateMedia({ media: "screen" });
  }
});

test("hai tab xung đột: xác nhận lưu bản của mình thành nháp mới", async ({
  page,
}, info) => {
  test.setTimeout(60_000);
  await signIn(page);
  await page.goto(`/giaovien/nhat-ky/${journalId}`);
  await expect(
    page.getByRole("heading", { name: "Bài học 你好" }).first(),
  ).toBeVisible();
  const response = await page.request.get(`/api/m04/journals/${journalId}`);
  const current = (await response.json()).data as {
    draftRevision: {
      version: number;
      title: string;
      summary: string | null;
      objectives: string | null;
      body: unknown;
      keyPoints: string | null;
      review: string | null;
      vocabulary: unknown[];
      grammar: unknown[];
    };
  };
  const other = await page.request.put(`/api/m04/journals/${journalId}/draft`, {
    data: {
      expectedVersion: current.draftRevision.version,
      draft: { ...current.draftRevision, title: "Bản từ tab khác" },
    },
  });
  expect(other.ok()).toBe(true);
  await page.getByRole("textbox", { name: "Tiêu đề" }).fill("Bản của tôi");
  await expect(
    page.getByRole("button", { name: "Lưu bản của tôi thành nháp mới" }),
  ).toBeVisible({ timeout: 15_000 });
  await page
    .getByRole("button", { name: "Lưu bản của tôi thành nháp mới" })
    .click();
  await page.screenshot({
    path: `tests/e2e/screenshots/m04-journal-${info.project.name}-vi-light-conflict.png`,
    fullPage: true,
  });
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Lưu bản của tôi thành nháp mới" })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "Bản của tôi" }).first(),
  ).toBeVisible();
  await expect
    .poll(() => owner.journalRevision.count({ where: { journalId } }))
    .toBe(2);
});
