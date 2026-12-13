import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect as baseExpect, test, type Page } from "@playwright/test";
import { activateStudent } from "@qllh/backend/m02";
import { hashToken, issueClassInvitations, m02TokenLink } from "@qllh/services";
import {
  activeTeacher,
  fixtureIds,
  owner,
  resetLoopbackSignInLimit,
} from "../support/m01-fixtures";
import {
  m03Class,
  m03Membership,
  m03Student,
  m03Lesson,
} from "../support/m03-fixtures";
import {
  m05Assignment,
  m05Attempt,
  m05Grade,
  m05Resubmitted,
  cleanupM05,
} from "../support/m05-fixtures";
import { cleanupSubmissionFixture } from "../support/m05-submissions-fixture";

const expect = baseExpect.configure({ timeout: 20_000 });

const suffix = randomUUID().slice(0, 8);
const ids = fixtureIds(suffix);
const email = ids.email("m05-student");
const password = `Student-M05-${suffix}!`;
const timezone = "Asia/Ho_Chi_Minh";
const screenshotRoot = "tests/e2e/screenshots/m05-grading";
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
  await owner.classroom.update({
    where: { id: classId },
    data: { name: "Tiếng Trung giao tiếp A2" },
  });
  await issueClassInvitations(
    {
      id: teacher.userId,
      role: "TEACHER",
      requestId: ids.requestId,
    },
    classId,
    { recipients: [{ email, name: "Minh Châu · 明珠" }] },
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
      name: "Minh Châu · 明珠",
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

async function signIn(page: Page, asTeacher = false) {
  await resetLoopbackSignInLimit();
  await page.goto(asTeacher ? "/giaovien" : "/hocvien");
  await page
    .getByRole("textbox", { name: "Email" })
    .fill(asTeacher ? ids.email("m05-teacher") : email);
  await page
    .locator('input[name="password"]')
    .fill(asTeacher ? teacherPassword : password);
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

async function gradePane(page: Page) {
  const switcher = page.getByRole("button", { name: "Chấm", exact: true });
  if ((page.viewportSize()?.width ?? 1280) < 768) await switcher.click();
}
test("chấm, trả, đề nghị xem lại và sửa kết quả", async ({
  page,
  browser,
}, info) => {
  test.setTimeout(180000);
  const learnerContext = await browser.newContext({
    baseURL: info.project.use.baseURL,
    viewport: page.viewportSize()!,
  });
  const learner = await learnerContext.newPage();
  try {
    const { targets, assignment: a } = await assignment({
      title: "Đọc hiểu · 阅读理解",
      body: "Viết lời chào đầu buổi học.",
    });
    const attempt = await m05Attempt(owner, {
      targetId: targets[0]!.id,
      text: "老师好！很高兴认识大家。",
    });
    await signIn(page, true);
    await signIn(learner);
    await page.goto("/giaovien/cham-bai");
    await page.getByRole("link", { name: "Chấm", exact: true }).first().click();
    await expect(page).toHaveURL(new RegExp(attempt.id));
    await gradePane(page);
    const score = page.getByRole("spinbutton", { name: "Điểm" });
    await score.fill("11");
    await expect(
      page.getByRole("alert").filter({ hasText: "Nhập điểm từ 0 đến 10" }),
    ).toBeVisible();
    await score.fill("6");
    await expect(
      page.getByRole("region", { name: "Tổng điểm lượt nộp" }),
    ).toContainText("6 / 10");
    await page
      .getByRole("textbox", { name: "Nhận xét", exact: true })
      .fill("Em đọc rõ ràng.");
    await checkLayout(page);
    await page
      .getByRole("button", { name: "Trả kết quả và chấm bài tiếp theo" })
      .click();
    await expect(page).toHaveURL(/\/giaovien\/cham-bai$/);
    await learner.goto("/hocvien/ket-qua");
    await learner.getByRole("link", { name: /Đọc hiểu/ }).click();
    const result = learner.locator("#ket-qua");
    await expect(result).toContainText("6/10");
    await result.getByRole("button", { name: "Đề nghị xem lại" }).click();
    const dialog = learner.getByRole("dialog");
    await dialog.getByRole("textbox").fill("Cô xem lại giúp em câu thứ hai.");
    await dialog.getByRole("button", { name: "Đề nghị xem lại" }).click();
    await expect(result).toContainText("Chờ giáo viên xem lại");
    await page.goto("/giaovien/cham-bai/" + attempt.id);
    await gradePane(page);
    await page.getByRole("button", { name: "Sửa theo đề nghị" }).click();
    await expect(
      page.getByRole("textbox", { name: "Lý do sửa kết quả" }),
    ).toBeVisible();
    await page
      .getByRole("textbox", { name: "Phản hồi cho học viên" })
      .fill("Câu thứ hai của em đúng.");
    await page
      .getByRole("textbox", { name: "Lý do sửa kết quả" })
      .fill("Tính thêm điểm câu hai.");
    await score.fill("9");
    await page
      .getByRole("button", { name: "Trả kết quả và gửi trả lời" })
      .click();
    await expect(page).toHaveURL(/\/giaovien\/cham-bai$/);
    await learner.goto("/hocvien/bai-tap/" + a.id + "#ket-qua");
    await expect(result).toContainText("9/10");
    await expect(result).toContainText("Câu thứ hai của em đúng.");
    await result.getByText(/Lịch sử kết quả/).click();
    await expect(result).toContainText("6/10");
    await checkLayout(learner);
  } finally {
    await learnerContext.close();
  }
});
test("hai thiết bị: trả ở máy khác không làm mất phần đang chấm", async ({
  page,
  browser,
}, info) => {
  test.setTimeout(180_000);
  const { targets } = await assignment({ title: "Chấm hai thiết bị" });
  const attempt = await m05Attempt(owner, {
    targetId: targets[0]!.id,
    text: "Bài làm.",
  });
  const otherContext = await browser.newContext({
    baseURL: info.project.use.baseURL,
    viewport: page.viewportSize()!,
  });
  const other = await otherContext.newPage();
  const url = `/giaovien/cham-bai/${attempt.id}`;
  const api = `**/api/m05/attempts/${attempt.id}/grade`;
  const score = (target: Page) =>
    target.getByRole("spinbutton", { name: "Điểm" });
  const feedback = (target: Page) =>
    target.getByRole("textbox", { name: "Nhận xét", exact: true });
  try {
    for (const target of [page, other]) {
      await signIn(target, true);
      await target.goto(url);
      await gradePane(target);
    }
    // Máy A mất kết nối tới máy chủ khi đang chấm; máy B trả kết quả.
    await page.route(`${api}**`, (route) => route.abort());
    await page.route(`${api}/**`, (route) => route.abort());
    await score(page).fill("5");
    await feedback(page).fill("Nhận xét của máy A.");
    await expect(
      page.getByRole("button", { name: "Thử lưu lại" }),
    ).toBeVisible();
    await score(other).fill("8");
    await feedback(other).fill("Nhận xét của máy B.");
    await other
      .getByRole("button", { name: "Trả kết quả và chấm bài tiếp theo" })
      .click();
    await expect(other).not.toHaveURL(new RegExp(attempt.id));
    await page.unrouteAll();
    await page.getByRole("button", { name: "Thử lưu lại" }).click();

    // TC-G05: hiện kết quả đã trả, phần của máy A còn đó và chưa gửi đi đâu.
    const leftover = page
      .getByRole("alert")
      .filter({ hasText: "Kết quả đã được trả trong lúc bạn đang sửa" });
    await expect(leftover).toContainText("Nhận xét của máy A.");
    await checkLayout(page);
    await page.screenshot({
      path: `${screenshotRoot}/leftover-${info.project.name}.png`,
      fullPage: true,
    });
    const rows = () =>
      owner.gradeRevision.findMany({
        where: { attemptId: attempt.id },
        orderBy: { number: "asc" },
        select: { state: true, feedback: true },
      });
    const returned = { state: "RETURNED", feedback: "Nhận xét của máy B." };
    expect(await rows()).toEqual([returned]);

    // TC-G08: mở bản sửa thì hỏi chọn bản, không tự ghi phần cũ vào.
    await page
      .getByRole("button", { name: "Sửa kết quả", exact: true })
      .click();
    await gradePane(page);
    await expect(
      page.getByText("Nội dung vừa được lưu ở nơi khác"),
    ).toBeVisible();
    await page.waitForTimeout(2_500);
    expect(await rows()).toEqual([
      returned,
      { state: "DRAFT", feedback: "Nhận xét của máy B." },
    ]);
    await page.getByRole("button", { name: "Giữ bản của tôi" }).click();
    await expect
      .poll(rows)
      .toEqual([returned, { state: "DRAFT", feedback: "Nhận xét của máy A." }]);
  } finally {
    await otherContext.close();
  }
});
test("trả hàng loạt đúng danh sách đã xem và trả lời đề nghị của lần nộp cũ", async ({
  page,
  browser,
}, info) => {
  test.skip(
    info.project.name !== "desktop",
    "Đổi kích thước ngay trong ca này.",
  );
  test.setTimeout(240_000);
  const members = [membershipId];
  for (const [index, name] of [
    "Nguyễn Minh Anh · 欧阳明月",
    "Trần Quốc Bảo",
    "Lê Thu Hà",
  ].entries()) {
    const row = await m03Student(owner, {
      workspaceId: teacher.workspaceId,
      suffix,
      name: "bulk" + index,
      code: "HVB" + index,
    });
    await owner.user.update({ where: { id: row.user.id }, data: { name } });
    members.push(
      (
        await m03Membership(owner, {
          workspaceId: teacher.workspaceId,
          classId,
          studentId: row.student.id,
          joinedAt: new Date(Date.now() - 86_400_000 * 3),
        })
      ).id,
    );
  }
  const title = "Luyện viết câu chào · 问候语";
  const { targets } = await assignment({ title, membershipIds: members });
  const attempts = [];
  for (const target of targets)
    attempts.push(
      await m05Attempt(owner, { targetId: target.id, text: "你好！" }),
    );
  const draft = (index: number, score: number | null) =>
    m05Grade(owner, {
      attemptId: attempts[index]!.id,
      teacherId: teacher.userId,
      state: "DRAFT",
      ...(score === null ? {} : { score }),
    });
  const first = await draft(0, 8);
  const second = await draft(1, 9);
  const third = await draft(2, 7);
  await owner.gradeRevision.update({
    where: { id: third.id },
    data: { score: null },
  });
  const states = async (...grades: { id: string }[]) =>
    Promise.all(
      grades.map(
        async ({ id }) =>
          (await owner.gradeRevision.findUniqueOrThrow({ where: { id } }))
            .state,
      ),
    );
  /** Ba cỡ màn, hai ngôn ngữ, hai nền; chụp lại ba tổ hợp để xem bằng mắt. */
  async function matrix(name: string, open: (locale: string) => Promise<void>) {
    for (const [width, locale, theme] of [
      [375, "vi", "light"],
      [375, "zh-CN", "dark"],
      [768, "zh-CN", "dark"],
      [1280, "vi", "light"],
    ] as const) {
      await page.setViewportSize({ width, height: width === 375 ? 812 : 900 });
      await page.emulateMedia({ colorScheme: theme });
      await page.context().addCookies(
        Object.entries({ locale, theme }).map(([key, value]) => ({
          name: key,
          value,
          url: info.project.use.baseURL!,
        })),
      );
      await open(locale);
      await checkLayout(page);
      await page.screenshot({
        path: `${screenshotRoot}/${name}-${width}-${locale}-${theme}.png`,
        animations: "disabled",
      });
    }
  }
  const studentContext = await browser.newContext({
    baseURL: info.project.use.baseURL,
  });
  const learner = await studentContext.newPage();
  try {
    await signIn(page, true);
    const row = page.getByRole("listitem").filter({ hasText: title });
    const dialog = page.getByRole("dialog");
    await matrix("bulk", async (locale) => {
      await page.goto("/giaovien/cham-bai");
      await row
        .getByRole("button", {
          name: locale === "vi" ? "Trả hàng loạt" : "批量返还",
        })
        .click();
      await expect(dialog).toContainText("8/10");
      await expect(dialog).toContainText("Trần Quốc Bảo");
    });

    // TC-G09: chấm xong thêm một bài khi hộp đang mở, lô đã chốt không đổi.
    const late = await draft(3, 10);
    await page.route("**/api/m05/grades/return-bulk", async (route) => {
      // Máy chủ đã trả xong nhưng phản hồi không về tới trình duyệt.
      await route.fetch();
      await route.abort();
    });
    await dialog.getByRole("button", { name: "Trả 2 bài" }).click();
    await expect(dialog.getByText("Chưa rõ đã trả hay chưa")).toHaveCount(2);
    await expect(
      dialog.getByRole("button", { name: "Thử lại 2 bài" }),
    ).toBeEnabled();
    // Chuột còn nằm trên nút vừa bấm: đo màu lúc bình thường, không phải lúc rê.
    await page.mouse.move(0, 0);
    await checkLayout(page);
    await page.screenshot({
      path: `${screenshotRoot}/bulk-unconfirmed-1280-vi-light.png`,
      animations: "disabled",
    });
    await page.unrouteAll();
    await dialog.getByRole("button", { name: "Thử lại 2 bài" }).click();
    await expect(dialog).toHaveCount(0);
    expect(await states(first, second, third, late)).toEqual([
      "RETURNED",
      "RETURNED",
      "DRAFT",
      "DRAFT",
    ]);
    expect(
      await owner.outboxEvent.count({
        where: { dedupeKey: { endsWith: first.id } },
      }),
    ).toBe(1);

    // TC-G14: học viên đề nghị xem lại lần nộp 1, rồi có lần nộp 2.
    await signIn(learner);
    await learner.goto(`/hocvien/bai-tap/${targets[0]!.assignmentId}#ket-qua`);
    const result = learner.locator("#ket-qua");
    await result.getByRole("button", { name: "Đề nghị xem lại" }).click();
    const ask = learner.getByRole("dialog");
    await ask.getByRole("textbox").fill("Cô xem lại giúp em câu thứ nhất.");
    await ask.getByRole("button", { name: "Đề nghị xem lại" }).click();
    await expect(result).toContainText("Chờ giáo viên xem lại");
    await m05Resubmitted(owner, {
      targetId: targets[0]!.id,
      teacherId: teacher.userId,
      text: "您好！",
    });

    await page.goto("/giaovien/cham-bai?loc=disputes");
    await row.getByText(/Đề nghị xem lại · 1/).click();
    await row.getByRole("link", { name: /Lần nộp 1/ }).click();
    await expect(page).toHaveURL(new RegExp(attempts[0]!.id));
    const reply = (locale: string) =>
      page.getByRole("textbox", {
        name: locale === "vi" ? "Phản hồi cho học viên" : "回复学员",
      });
    await matrix("review", async (locale) => {
      await page.goto(`/giaovien/cham-bai/${attempts[0]!.id}?loc=disputes`);
      if (page.viewportSize()!.width < 768)
        await page
          .getByRole("button", {
            name: locale === "vi" ? "Chấm" : "批改",
            exact: true,
          })
          .click();
      await expect(
        page.getByText("Cô xem lại giúp em câu thứ nhất."),
      ).toBeVisible();
      await page
        .getByRole("button", {
          name: locale === "vi" ? "Giữ kết quả" : "保留原成绩",
        })
        .click();
      await reply(locale).fill("Câu thứ nhất đã tính đủ điểm.");
    });
    await page
      .getByRole("button", { name: "Gửi trả lời, giữ kết quả" })
      .click();
    await expect(reply("vi")).toHaveCount(0);
    await learner.reload();
    await expect(result).toContainText("Câu thứ nhất đã tính đủ điểm.");
    expect(
      await owner.gradeRevision.count({
        where: { attemptId: attempts[0]!.id },
      }),
    ).toBe(1);
  } finally {
    await studentContext.close();
  }
});
test("ma trận 30 học viên × 20 bài và các màn kết quả ở 375/768/1280 px", async ({
  page,
  browser,
}, info) => {
  test.skip(
    info.project.name !== "desktop",
    "Đổi kích thước ngay trong ma trận.",
  );
  test.setTimeout(1200000);
  await cleanupM05(owner, [teacher.workspaceId]);
  const studentContext = await browser.newContext({
    baseURL: info.project.use.baseURL,
  });
  const student = await studentContext.newPage();
  try {
    await signIn(page, true);
    await signIn(student);
    await page.goto("/giaovien/cham-bai");
    const noMatch = page.getByRole("textbox", { name: "Tìm theo tên bài" });
    await noMatch.fill("Không khớp");
    await expect(
      page.getByText("Đã chấm hết bài trong danh sách này"),
    ).toBeVisible();
    const long = "Đọc hiểu hội thoại · 阅读理解与书面表达练习";
    const studentId = (
      await owner.membership.findUniqueOrThrow({ where: { id: membershipId } })
    ).studentId;
    const lesson = await m03Lesson(owner, {
      workspaceId: teacher.workspaceId,
      classId,
      teacherId: teacher.userId,
      startsAt: new Date(Date.now() - 3600000 * 24),
      status: "COMPLETED",
    });
    const roster = [membershipId];
    for (let i = 1; i < 30; i++) {
      const m = await m03Student(owner, {
        workspaceId: teacher.workspaceId,
        suffix,
        name: "grade" + i,
        code: "HV" + (900 + i),
      });
      await owner.user.update({
        where: { id: m.user.id },
        data: {
          name:
            i === 1
              ? "Nguyễn Minh Anh · 欧阳明月 阅读与汉语学习"
              : "Học viên " + i,
        },
      });
      roster.push(
        (
          await m03Membership(owner, {
            workspaceId: teacher.workspaceId,
            classId,
            studentId: m.student.id,
            joinedAt: new Date(Date.now() - 86400000 * 3),
          })
        ).id,
      );
    }
    let attemptId = "",
      assignmentId = "";
    for (let i = 0; i < 20; i++) {
      const { assignment: row, targets } = await assignment({
        membershipIds: roster,
        title: long + " " + (i + 1),
        lessonId: lesson.id,
        maxScore: i % 2 ? 100 : 10,
        body: "阅读下面的对话，并用自己的话回答问题。",
      });
      const a = await m05Attempt(owner, {
        targetId: targets[0]!.id,
        text: "小明喜欢早起读书。每周三，他和朋友们一起练习汉语。",
      });
      if (!i) {
        assignmentId = row.id;
        attemptId = a.id;
        await m05Grade(owner, {
          attemptId: a.id,
          teacherId: teacher.userId,
          score: 8,
          feedback: "Em tìm đúng ý chính và diễn đạt rõ ràng.",
        });
      }
      if (i === 1) attemptId = a.id;
    }
    const classroom = "/giaovien/lop-hoc/" + classId,
      profile = "/giaovien/hoc-vien/" + studentId;
    const screens = [
      { name: "queue", page, path: "/giaovien/cham-bai", proof: long },
      {
        name: "editor",
        page,
        path: "/giaovien/cham-bai/" + attemptId,
        proof: "小明喜欢",
      },
      {
        name: "book",
        page,
        path: classroom + "?tab=bai-tap&xem=bang-diem",
        proof: "8/10",
      },
      {
        name: "feedback",
        page,
        path:
          classroom + "?tab=nhan-xet&buoi=" + lesson.id + "&hv=" + roster[1],
        proof: long,
      },
      { name: "profile", page, path: profile + "?tab=bai-tap", proof: "8/10" },
      { name: "results", page: student, path: "/hocvien/ket-qua", proof: long },
      {
        name: "class-results",
        page: student,
        path: "/hocvien/lop-hoc/" + membershipId + "?tab=ket-qua",
        proof: long,
      },
      {
        name: "result",
        page: student,
        path: "/hocvien/bai-tap/" + assignmentId + "#ket-qua",
        proof: "8/10",
      },
    ];
    for (const width of [375, 768, 1280])
      for (const locale of ["vi", "zh-CN"])
        for (const theme of ["light", "dark"] as const) {
          for (const p of [page, student]) {
            await p.setViewportSize({
              width,
              height: width === 375 ? 812 : 900,
            });
            await p.emulateMedia({ colorScheme: theme });
            await p.context().addCookies(
              ["locale", "theme"].map((name, i) => ({
                name,
                value: [locale, theme][i]!,
                url: info.project.use.baseURL!,
              })),
            );
          }
          for (const screen of screens) {
            await screen.page.goto(screen.path);
            if (screen.name === "book" && width === 375)
              await screen.page
                .getByRole("combobox", {
                  name: locale === "vi" ? "Chọn học viên" : "选择学员",
                })
                .selectOption(membershipId);
            const visible = screen.page
              .getByText(screen.proof, { exact: false })
              .filter({ visible: true })
              .first();
            await expect(
              visible,
              `${screen.name} ${width} ${locale} ${theme}`,
            ).toBeVisible();
            if (
              ["feedback", "profile", "class-results", "result"].includes(
                screen.name,
              )
            )
              await visible.scrollIntoViewIfNeeded();
            await checkLayout(screen.page);
            if (screen.name === "editor" && width === 375) {
              await screen.page
                .getByRole("button", {
                  name: locale === "vi" ? "Chấm" : "批改",
                  exact: true,
                })
                .click();
              await checkLayout(screen.page);
            }
            if (screen.name === "editor") {
              const scale = screen.page.getByText("/100", { exact: true });
              expect(
                await scale.evaluate((element) => {
                  const panel = element.closest("section")!;
                  return (
                    element.getBoundingClientRect().right <=
                    panel.getBoundingClientRect().right - 8
                  );
                }),
              ).toBe(true);
            }
            if (
              (locale === "vi" && theme === "light" && width !== 768) ||
              (locale === "zh-CN" && theme === "dark" && width === 768)
            ) {
              await screen.page.screenshot({
                path: `${screenshotRoot}/${screen.name}-${width}-${locale}-${theme}.png`,
                animations: "disabled",
              });
            }
          }
        }
  } finally {
    await studentContext.close();
  }
});
