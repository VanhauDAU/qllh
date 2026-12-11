import { randomUUID } from "node:crypto";
import sharp from "../../backend/services/node_modules/sharp/dist/index.mjs";
import {
  DeleteObjectCommand,
  GetBucketCorsCommand,
  ListObjectsV2Command,
  PutBucketCorsCommand,
  PutObjectCommand,
} from "@aws-sdk/client-s3";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { activateStudent } from "@qllh/backend/m02";
import {
  createJournal,
  saveJournalDraft,
  publishJournal,
  saveJournalPrivateNote,
  processUploadedObject,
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
import { m04Document, m04Share } from "../support/m04-fixtures";
import {
  m04Bucket,
  m04Storage,
} from "../../backend/services/src/m04/storage/s3";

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
  // Next.js gửi metadata bất đồng bộ; đợi tiêu đề trước khi chạy axe.
  await expect.poll(() => page.title(), { timeout: 15_000 }).not.toBe("");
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
  if (teacher) {
    const listed = await m04Storage.send(
      new ListObjectsV2Command({
        Bucket: m04Bucket(),
        Prefix: `ws/${teacher.workspaceId}/`,
      }),
    );
    for (const item of listed.Contents ?? [])
      if (item.Key)
        await m04Storage.send(
          new DeleteObjectCommand({ Bucket: m04Bucket(), Key: item.Key }),
        );
  }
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
    // Giao diện mới mở sẵn nhật ký mới nhất; nội dung phải đọc được ngay.
    await expect(page.locator("[data-journal-print]")).toBeVisible();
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

test("soạn ảnh và tài liệu thật, xem trước, đăng và học viên tải tệp", async ({
  page,
}, info) => {
  test.setTimeout(180_000);
  if (info.project.name === "mobile")
    await page.setViewportSize({ width: 390, height: 844 });
  const actor = {
    id: teacher.userId,
    role: "TEACHER" as const,
    requestId: ids.requestId,
  };
  const lesson = await m03Lesson(owner, {
    workspaceId: teacher.workspaceId,
    classId,
    teacherId: teacher.userId,
    startsAt: new Date("2026-01-05T12:00:00Z"),
    status: "COMPLETED",
  });
  await owner.lesson.update({
    where: { id: lesson.id },
    data: { publishedAt: new Date("2026-01-05T12:00:00Z") },
  });
  const mediaJournal = await createJournal(actor, lesson.id);
  await saveJournalDraft(actor, mediaJournal.id, {
    expectedVersion: 0,
    draft: {
      title: "Ảnh và tài liệu lớp",
      summary: null,
      objectives: null,
      body: {
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [{ type: "text", text: "Bài có ảnh" }],
          },
        ],
      },
      keyPoints: null,
      review: null,
      vocabulary: [],
      grammar: [],
    },
  });
  const document = await m04Document(owner, {
    workspaceId: teacher.workspaceId,
    teacherId: teacher.userId,
    name: "Tài liệu cho lớp.pdf",
  });
  await m04Storage.send(
    new PutObjectCommand({
      Bucket: m04Bucket(),
      Key: document.asset.derivedObjectKey!,
      Body: Buffer.concat([
        Buffer.from("%PDF-1.4\n%%EOF"),
        Buffer.alloc(986, 32),
      ]),
      ContentType: "application/pdf",
    }),
  );
  await m04Share(owner, {
    workspaceId: teacher.workspaceId,
    teacherId: teacher.userId,
    classId,
    versionId: document.version.id,
  });
  await signIn(page);
  await page.goto(`/giaovien/nhat-ky/${mediaJournal.id}`);
  await expect(
    page.getByRole("heading", { name: "Ảnh và tài liệu lớp" }).first(),
  ).toBeVisible();
  const png = await sharp({
    create: { width: 320, height: 180, channels: 3, background: "#137c63" },
  })
    .png()
    .toBuffer();
  // RustFS local dùng chung giữa các worktree; giữ cả origin của E2E trước PUT.
  const bucket = m04Bucket();
  const cors = await m04Storage.send(
    new GetBucketCorsCommand({ Bucket: bucket }),
  );
  const uploadOrigin = new URL(
    info.project.use.baseURL ?? "http://localhost:3000",
  ).origin;
  const origins = [
    ...new Set([...(cors.CORSRules?.[0]?.AllowedOrigins ?? []), uploadOrigin]),
  ];
  await m04Storage.send(
    new PutBucketCorsCommand({
      Bucket: bucket,
      CORSConfiguration: {
        CORSRules: [
          {
            AllowedOrigins: origins,
            AllowedMethods: ["PUT", "GET", "HEAD"],
            AllowedHeaders: ["content-type"],
            ExposeHeaders: ["etag"],
            MaxAgeSeconds: 600,
          },
        ],
      },
    }),
  );
  await page.locator('input[type="file"][accept*=".png"]').setInputFiles({
    name: "qua-lon.png",
    mimeType: "image/png",
    buffer: Buffer.alloc(20_000_001),
  });
  await expect(page.locator("[data-upload-placeholder]")).toContainText(
    "Tải ảnh lỗi",
  );
  await page.screenshot({
    path: `tests/e2e/screenshots/m04-acceptance-editor-upload-error-${info.project.name}.png`,
    fullPage: true,
  });
  await page
    .locator("[data-upload-placeholder]")
    .getByRole("button", { name: "Bỏ" })
    .click();
  await expect(page.locator("[data-upload-placeholder]")).toHaveCount(0);
  await page.route("**/api/m04/uploads", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 700));
    await route.continue();
  });
  await page
    .locator('input[type="file"][accept*=".png"]')
    .setInputFiles({ name: "anh-lop.png", mimeType: "image/png", buffer: png });
  await expect(page.locator("[data-upload-placeholder]")).toContainText(
    "Đang tải ảnh lên",
  );
  await page.screenshot({
    path: `tests/e2e/screenshots/m04-acceptance-editor-upload-progress-${info.project.name}.png`,
    fullPage: true,
  });
  expect(
    await owner.journalRevisionImage.count({
      where: { revision: { journalId: mediaJournal.id } },
    }),
  ).toBe(0);
  let assetId = "";
  await expect
    .poll(
      async () => {
        const image = await owner.journalImage.findFirst({
          where: { journalId: mediaJournal.id },
          include: { asset: true },
        });
        if (image) assetId = image.assetId;
        return (
          image?.asset.status === "UPLOADED" || image?.asset.status === "READY"
        );
      },
      { timeout: 30_000 },
    )
    .toBe(true);
  if (
    (await owner.mediaAsset.findUniqueOrThrow({ where: { id: assetId } }))
      .status === "UPLOADED"
  )
    await processUploadedObject({
      assetId,
      workspaceId: teacher.workspaceId,
      requestId: ids.requestId,
    });
  await expect(page.locator(`img[src*="${assetId}"]`).first()).toBeVisible({
    timeout: 30_000,
  });
  await expect
    .poll(
      () =>
        owner.journalRevisionImage.count({
          where: { revision: { journalId: mediaJournal.id } },
        }),
      { timeout: 15_000 },
    )
    .toBe(1);
  await page.goto(`/giaovien/nhat-ky/${mediaJournal.id}?tab=tai-lieu`);
  await page.getByRole("button", { name: "Thêm tài liệu" }).click();
  await page.getByRole("menuitem", { name: "Chọn từ kho tài liệu" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /Tài liệu cho lớp/ })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Chọn 1 tài liệu" })
    .click();
  await expect(page.getByText("Tài liệu cho lớp.pdf").first()).toBeVisible();
  await expect
    .poll(
      () => owner.lessonDocument.count({ where: { lessonId: lesson.id } }),
      { timeout: 15_000 },
    )
    .toBe(1);
  await page.getByRole("button", { name: "Xem trước" }).first().click();
  await expect(page.locator(`img[src*="${assetId}"]`).first()).toBeVisible();
  await expect(page.getByText("Tài liệu cho lớp.pdf").first()).toBeVisible();
  await audit(page);
  await page.screenshot({
    path: `tests/e2e/screenshots/m04-journal-media-${info.project.name}-vi-light-preview.png`,
    fullPage: true,
  });
  const baseURL = info.project.use.baseURL ?? "http://localhost:3101";
  await page.context().addCookies([
    { name: "locale", value: "zh-CN", url: baseURL },
    { name: "theme", value: "dark", url: baseURL },
  ]);
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto(`/giaovien/nhat-ky/${mediaJournal.id}`);
  await page.getByRole("button", { name: "预览" }).first().click();
  await expect(page.locator(`img[src*="${assetId}"]`).first()).toBeVisible();
  await audit(page);
  await page.screenshot({
    path: `tests/e2e/screenshots/m04-journal-media-${info.project.name}-zh-CN-dark-preview.png`,
    fullPage: true,
  });
  await page.context().addCookies([
    { name: "locale", value: "vi", url: baseURL },
    { name: "theme", value: "light", url: baseURL },
  ]);
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto(`/giaovien/nhat-ky/${mediaJournal.id}`);
  await page
    .getByRole("button", { name: "Đăng nhật ký" })
    .filter({ visible: true })
    .first()
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Đăng nhật ký" })
    .click();
  await expect
    .poll(
      async () =>
        (
          await owner.journal.findUniqueOrThrow({
            where: { id: mediaJournal.id },
          })
        ).status,
    )
    .toBe("PUBLISHED");
  await page.context().clearCookies();
  await resetLoopbackSignInLimit();
  await page.goto("/hocvien");
  await page.getByRole("textbox", { name: "Email" }).fill(studentEmail);
  await page.locator('input[name="password"]').fill(studentPassword);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Đăng nhập", exact: true }),
  ).toHaveCount(0);
  await page.goto(`/hocvien/lop-hoc/${membershipId}?tab=nhat-ky`);
  await expect(
    page.getByText("Ảnh và tài liệu lớp", { exact: true }),
  ).toBeVisible();
  await expect(page.locator("[data-journal-print]")).toBeVisible();
  await expect(
    page
      .locator(`img[src*="/api/m04/me/journals/${mediaJournal.id}/files/"]`)
      .first(),
  ).toBeVisible();
  const download = page.getByRole("link", { name: "Tải xuống" }).last();
  await expect(download).toBeVisible();
  const response = await page.request.get(await download.getAttribute("href")!);
  expect(response.status()).toBe(200);
  await audit(page);
  await page.screenshot({
    path: `tests/e2e/screenshots/m04-journal-media-${info.project.name}-vi-light-student.png`,
    fullPage: true,
  });
  await page.context().addCookies([
    { name: "locale", value: "zh-CN", url: baseURL },
    { name: "theme", value: "dark", url: baseURL },
  ]);
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto(`/hocvien/lop-hoc/${membershipId}?tab=nhat-ky`);
  await expect(page.locator("[data-journal-print]")).toBeVisible();
  await expect(
    page
      .locator(`img[src*="/api/m04/me/journals/${mediaJournal.id}/files/"]`)
      .first(),
  ).toBeVisible();
  await audit(page);
  await page.screenshot({
    path: `tests/e2e/screenshots/m04-journal-media-${info.project.name}-zh-CN-dark-student.png`,
    fullPage: true,
  });
});

test("hẹn đăng rồi hủy hẹn trong giao diện giáo viên", async ({
  page,
}, info) => {
  test.setTimeout(90_000);
  if (info.project.name === "mobile")
    await page.setViewportSize({ width: 390, height: 844 });
  const actor = {
    id: teacher.userId,
    role: "TEACHER" as const,
    requestId: ids.requestId,
  };
  const startsAt = new Date(
    Math.ceil((Date.now() + 3_600_000) / 60_000) * 60_000,
  );
  const lesson = await m03Lesson(owner, {
    workspaceId: teacher.workspaceId,
    classId,
    teacherId: teacher.userId,
    startsAt,
    status: "SCHEDULED",
  });
  const journal = await createJournal(actor, lesson.id);
  const scheduledDoc = await m04Document(owner, {
    workspaceId: teacher.workspaceId,
    teacherId: teacher.userId,
    name: "Tài liệu hẹn chia sẻ.pdf",
  });
  await saveJournalDraft(actor, journal.id, {
    expectedVersion: 0,
    draft: {
      title: "Nhật ký hẹn đăng",
      summary: null,
      objectives: null,
      body: {
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [{ type: "text", text: "Nội dung hẹn đăng" }],
          },
        ],
      },
      keyPoints: null,
      review: null,
      vocabulary: [],
      grammar: [],
    },
    attachments: [{ kind: "DOCUMENT", versionId: scheduledDoc.version.id }],
  });
  await signIn(page);
  await page.goto(`/giaovien/nhat-ky/${journal.id}`);
  await page
    .getByRole("button", { name: "Hẹn giờ đăng" })
    .filter({ visible: true })
    .first()
    .click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.locator('input[type="datetime-local"]')).not.toHaveValue(
    "",
  );
  await expect(dialog.getByText("Tài liệu hẹn chia sẻ.pdf")).toBeVisible();
  await dialog.getByRole("checkbox").first().check();
  await dialog.getByRole("button", { name: "Hẹn giờ đăng" }).click();
  await expect
    .poll(async () =>
      Boolean(
        (await owner.journal.findUniqueOrThrow({ where: { id: journal.id } }))
          .scheduledPublishAt,
      ),
    )
    .toBe(true);
  expect(
    (await owner.journal.findUniqueOrThrow({ where: { id: journal.id } }))
      .scheduledShareVersionIds,
  ).toContain(scheduledDoc.version.id);
  await expect(page.getByText(/Đã hẹn/).first()).toBeVisible();
  await audit(page);
  await page.screenshot({
    path: `tests/e2e/screenshots/m04-journal-media-${info.project.name}-vi-light-scheduled.png`,
    fullPage: true,
  });
  await page.goto("/giaovien/nhat-ky");
  // Buổi chưa tới nằm trong nhóm thu gọn khi danh sách đã có buổi cũ.
  await page.locator("summary").filter({ hasText: "Buổi sắp tới" }).click();
  // Danh sách có cả bản desktop/mobile; chỉ kiểm thẻ đang hiển thị.
  await expect(
    page
      .getByText("Nhật ký hẹn đăng", { exact: true })
      .filter({ visible: true })
      .first(),
  ).toBeVisible();
  await expect(
    page
      .getByText(/Đã hẹn/)
      .filter({ visible: true })
      .first(),
  ).toBeVisible();
  await audit(page);
  await page.screenshot({
    path: `tests/e2e/screenshots/m04-journal-media-${info.project.name}-vi-light-scheduled-list.png`,
    fullPage: true,
  });
  const baseURL = info.project.use.baseURL ?? "http://localhost:3101";
  await page.context().addCookies([
    { name: "locale", value: "zh-CN", url: baseURL },
    { name: "theme", value: "dark", url: baseURL },
  ]);
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto(`/giaovien/nhat-ky/${journal.id}`);
  await expect(page.getByText(/已预约/).first()).toBeVisible();
  await audit(page);
  await page.screenshot({
    path: `tests/e2e/screenshots/m04-journal-media-${info.project.name}-zh-CN-dark-scheduled.png`,
    fullPage: true,
  });
  await page
    .getByRole("button", { name: "取消预约" })
    .filter({ visible: true })
    .first()
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "取消预约" })
    .click();
  await expect
    .poll(
      async () =>
        (await owner.journal.findUniqueOrThrow({ where: { id: journal.id } }))
          .scheduledPublishAt,
    )
    .toBeNull();
});
