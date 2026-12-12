import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";
import { activateStudent } from "@qllh/backend/m02";
import {
  hashToken,
  issueClassInvitations,
  m02TokenLink,
  saveLessonPlan,
} from "@qllh/services";
import { activeTeacher, fixtureIds, owner, resetLoopbackSignInLimit } from "./m01-fixtures"; // prettier-ignore
import { m03Class, m03Lesson } from "./m03-fixtures";
import { m04Root } from "./m04-fixtures";

/** Dựng lớp có giáo viên và học viên đăng nhập được cho E2E chương trình. */
const TZ = "Asia/Ho_Chi_Minh";
const DAY = 24 * 3_600_000;

export async function programPortal(suffix: string, tag: string) {
  const ids = fixtureIds(suffix);
  const password = `Chuongtrinh-${randomUUID().slice(0, 8)}-A!`;
  const teacher = await activeTeacher(suffix, tag, password);
  const actor = {
    id: teacher.userId,
    role: "TEACHER" as const,
    requestId: ids.requestId,
  };
  const base = { workspaceId: teacher.workspaceId, teacherId: teacher.userId };
  await m04Root(owner, teacher.workspaceId, teacher.userId);
  let classNo = 0;

  const addClass = async () =>
    m03Class(owner, { ...base, tag: `${suffix}${++classNo}` });

  const enrol = async (classId: string, name: string) => {
    const email = ids.email(`${tag}-${name}`);
    const studentPassword = `Hocvien-${randomUUID().slice(0, 8)}-B!`;
    await issueClassInvitations(actor, classId, {
      recipients: [{ email, name: `Học viên ${name}` }],
    });
    const invitation = await owner.invitation.findFirstOrThrow({
      where: { workspaceId: teacher.workspaceId, emailNormalized: email },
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
        name: `Học viên ${name}`,
        phoneE164: `+847${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`,
        password: studentPassword,
        locale: "vi",
        timezone: TZ,
      },
      new Headers(),
    );
    const membership = await owner.membership.findFirstOrThrow({
      where: { classId, student: { user: { email } } },
    });
    return { email, password: studentPassword, membershipId: membership.id };
  };

  return {
    ids,
    actor,
    teacher,
    teacherLogin: { email: ids.email(tag), password },
    addClass,
    enrol,
    addLesson: (
      classId: string,
      days: number,
      status?: "DRAFT" | "SCHEDULED" | "COMPLETED" | "CANCELLED",
    ) =>
      m03Lesson(owner, {
        ...base,
        classId,
        startsAt: new Date(Date.now() + days * DAY),
        status,
      }),
    plan: async (
      lessonId: string,
      fields: Partial<
        Record<
          | "title"
          | "objectives"
          | "content"
          | "preparation"
          | "studentNotes"
          | "teacherNote",
          string
        >
      > & { steps?: Array<{ title: string; minutes: number; note: string }> },
    ) =>
      saveLessonPlan(actor, lessonId, {
        title: "",
        objectives: "",
        content: "",
        preparation: "",
        studentNotes: "",
        teacherNote: "",
        steps: [],
        ...fields,
        expectedVersion:
          (await owner.lessonPlan.findUnique({ where: { lessonId } }))
            ?.version ?? 0,
      }),
  };
}
export type ProgramPortal = Awaited<ReturnType<typeof programPortal>>;

export async function signIn(
  page: Page,
  portal: "/giaovien" | "/hocvien",
  login: { email: string; password: string },
) {
  await resetLoopbackSignInLimit();
  // Hộp nhắc "buổi đang bắt đầu" không thuộc các kịch bản này.
  await page.addLocatorHandler(
    page.getByRole("dialog", { name: /đang bắt đầu/i }),
    (dialog) => dialog.getByRole("button", { name: "Đóng" }).click(),
  );
  await page.goto(portal);
  await page.getByRole("textbox", { name: "Email" }).fill(login.email);
  await page.locator('input[name="password"]').fill(login.password);
  const submit = page.getByRole("button", { name: "Đăng nhập", exact: true });
  await submit.click();
  await expect(submit).toHaveCount(0, { timeout: 30_000 });
}

/** Không lỗi axe mức nghiêm trọng, không tràn ngang. */
export async function audit(page: Page) {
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
  // Tràn ngang: nêu đích danh phần tử để dễ sửa.
  expect(
    await page.evaluate(() =>
      document.documentElement.scrollWidth <= innerWidth + 1
        ? []
        : [...document.querySelectorAll("main *")]
            .filter((el) => {
              if (el.getBoundingClientRect().right <= innerWidth + 1)
                return false;
              // Bỏ qua phần nằm trong khung tự cuộn/cắt.
              for (let up = el.parentElement; up; up = up.parentElement)
                if (getComputedStyle(up).overflowX !== "visible") return false;
              return true;
            })
            .slice(0, 8)
            .map((el) => `${el.tagName}.${el.getAttribute("class") ?? ""}`),
    ),
  ).toEqual([]);
}
