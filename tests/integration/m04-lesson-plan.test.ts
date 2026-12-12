import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { actorTransaction, db } from "@qllh/database";
import { listenChannels, REALTIME_CHANNEL } from "@qllh/database/listen";
import {
  applyPlanTemplate,
  copyLessonPlan,
  createPlanTemplate,
  deletePlanTemplate,
  getLessonFeedbackBoard,
  getLessonPlan,
  getMyProgram,
  getProgram,
  listPlanTemplates,
  provisionTeacher,
  saveClassSyllabus,
  saveLessonPlan,
  teacherTransaction,
  updateLesson,
  updatePlanTemplate,
} from "@qllh/services";
import {
  cleanupFixtures,
  fixtureAdmin,
  fixtureIds,
  owner,
} from "../support/m01-fixtures";
import {
  m03Class,
  m03Lesson,
  m03Membership,
  m03Student,
} from "../support/m03-fixtures";
import { cleanupM04 } from "../support/m04-fixtures";

/*
 * Chương trình lớp (ADR 0013 đợt 3): giáo án tự lưu có phiên bản, sao chép,
 * mẫu theo workspace (≤ 30), tổng quan lớp. Từ ADR 0015 mọi thứ ở đây là BẢN
 * SOẠN: học viên chỉ thấy lịch buổi, không thấy chữ nào cho tới khi công bố
 * (phần công bố ở m04-program-publication.test.ts). RLS theo workspace;
 * migration chuyển `Lesson.plan` sang `LessonPlan.content` (Q07).
 */
const suffix = randomUUID().slice(0, 8);
const ids = fixtureIds(suffix);
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
let teacher: { userId: string; workspaceId: string };
let other: { userId: string; workspaceId: string };
let classId = "";
let otherClassId = "";
type Person = Awaited<ReturnType<typeof m03Student>>;
let person: Person;
let member: { id: string };
let slot = 0;

const actor = (who = teacher) => ({
  id: who.userId,
  role: "TEACHER" as const,
  requestId: ids.requestId,
});
const studentActor = () => ({
  id: person.user.id,
  email: person.user.email,
  role: "STUDENT" as const,
  requestId: ids.requestId,
});
const codeOf = (error: unknown) => (error as { code?: string }).code;
async function rejects(work: () => Promise<unknown>) {
  try {
    await work();
  } catch (error) {
    return error;
  }
  throw new Error("expected rejection");
}

function lesson(
  options: {
    classId?: string;
    status?: "DRAFT" | "SCHEDULED" | "COMPLETED" | "CANCELLED";
    who?: typeof teacher;
  } = {},
) {
  const who = options.who ?? teacher;
  return m03Lesson(owner, {
    workspaceId: who.workspaceId,
    classId: options.classId ?? classId,
    teacherId: who.userId,
    status: options.status,
    startsAt: new Date(Date.now() + 2 * DAY + slot++ * 3 * HOUR),
  });
}

const plan = {
  title: "Bài 5 — Hỏi đường",
  objectives: "Hỏi và chỉ đường bằng 5 mẫu câu.",
  steps: [
    { title: "Khởi động", minutes: 10, note: "Trò chơi bản đồ" },
    { title: "Bài mới", minutes: 40, note: "" },
  ],
  content: "Từ vựng: rẽ trái, rẽ phải, đi thẳng.",
  preparation: "Bản đồ in A3",
  studentNotes: "Học thuộc 5 mẫu câu.",
  teacherNote: "BÍ MẬT: nhóm 2 hay nói chuyện riêng",
};

beforeAll(async () => {
  const adminId = await fixtureAdmin(suffix);
  const admin = {
    id: adminId,
    role: "ADMIN" as const,
    requestId: ids.requestId,
  };
  teacher = await provisionTeacher(admin, {
    name: `Giáo viên ${suffix}`,
    email: ids.email("plan"),
    phoneE164: `+849${Date.now().toString().slice(-8)}`,
    workspaceName: `M04 program ${suffix}`,
    workspaceSlug: `it-m04-plan-${suffix}`,
  });
  other = await provisionTeacher(admin, {
    name: `Giáo viên khác ${suffix}`,
    email: ids.email("plan-other"),
    phoneE164: `+848${Date.now().toString().slice(-8)}`,
    workspaceName: `M04 program other ${suffix}`,
    workspaceSlug: `it-m04-plan-o-${suffix}`,
  });
  classId = (
    await m03Class(owner, {
      workspaceId: teacher.workspaceId,
      teacherId: teacher.userId,
      tag: `${suffix}a`,
    })
  ).id;
  otherClassId = (
    await m03Class(owner, {
      workspaceId: other.workspaceId,
      teacherId: other.userId,
      tag: `${suffix}b`,
    })
  ).id;
  person = await m03Student(owner, {
    workspaceId: teacher.workspaceId,
    suffix: `${suffix}hv`,
    name: "plan",
    code: `HVP${suffix}`,
  });
  member = await m03Membership(owner, {
    workspaceId: teacher.workspaceId,
    classId,
    studentId: person.student.id,
    joinedAt: new Date("2026-01-01T00:00:00Z"),
  });
});
afterAll(async () => {
  await cleanupM04(owner, [teacher.workspaceId, other.workspaceId]);
  await cleanupFixtures(suffix);
  await owner.$disconnect();
  await db.$disconnect();
});

describe("M04 giáo án — tự lưu", () => {
  it("lưu có phiên bản; lệch phiên bản → LESSON_PLAN_STALE; bước trống bị bỏ", async () => {
    const row = await lesson();
    const first = await saveLessonPlan(actor(), row.id, {
      ...plan,
      steps: [...plan.steps, { title: "  ", minutes: 0, note: "" }],
      expectedVersion: 0,
    });
    expect(first.version).toBe(1);
    const second = await saveLessonPlan(actor(), row.id, {
      ...plan,
      content: "Sửa nội dung",
      expectedVersion: 1,
    });
    expect(second.version).toBe(2);
    const stale = await rejects(() =>
      saveLessonPlan(actor(), row.id, { ...plan, expectedVersion: 1 }),
    );
    expect(codeOf(stale)).toBe("LESSON_PLAN_STALE");
    // Tạo lần đầu mà gửi version khác 0 cũng là lệch.
    const fresh = await lesson();
    expect(
      codeOf(
        await rejects(() =>
          saveLessonPlan(actor(), fresh.id, { ...plan, expectedVersion: 3 }),
        ),
      ),
    ).toBe("LESSON_PLAN_STALE");
    const read = await getLessonPlan(actor(), row.id);
    expect(read.plan).toMatchObject({
      content: "Sửa nội dung",
      version: 2,
      teacherNote: plan.teacherNote,
    });
    expect(read.plan.steps).toHaveLength(2);
    expect(read.writable).toBe(true);
  });

  it("schema: quá 20 bước hoặc phút ngoài 0–600 → LESSON_PLAN_INVALID", async () => {
    const row = await lesson();
    const many = Array.from({ length: 21 }, (_, i) => ({
      title: `Bước ${i}`,
      minutes: 1,
      note: "",
    }));
    for (const steps of [many, [{ title: "x", minutes: 601, note: "" }]])
      expect(
        codeOf(
          await rejects(() =>
            saveLessonPlan(actor(), row.id, {
              ...plan,
              steps,
              expectedVersion: 0,
            }),
          ),
        ),
      ).toBe("LESSON_PLAN_INVALID");
  });

  it("buổi đã hủy chỉ đọc (LESSON_PLAN_LOCKED)", async () => {
    const row = await lesson({ status: "CANCELLED" });
    expect(
      codeOf(
        await rejects(() =>
          saveLessonPlan(actor(), row.id, { ...plan, expectedVersion: 0 }),
        ),
      ),
    ).toBe("LESSON_PLAN_LOCKED");
    expect((await getLessonPlan(actor(), row.id)).writable).toBe(false);
  });

  it("sao chép từ buổi khác ghi đè giáo án; nguồn trống → LESSON_PLAN_SOURCE_EMPTY", async () => {
    const source = await lesson();
    await saveLessonPlan(actor(), source.id, { ...plan, expectedVersion: 0 });
    const target = await lesson();
    await saveLessonPlan(actor(), target.id, {
      title: "Cũ",
      expectedVersion: 0,
    });
    const copied = await copyLessonPlan(actor(), target.id, {
      fromLessonId: source.id,
      expectedVersion: 1,
    });
    expect(copied).toMatchObject({ title: plan.title, version: 2 });
    const empty = await lesson();
    expect(
      codeOf(
        await rejects(() =>
          copyLessonPlan(actor(), target.id, {
            fromLessonId: empty.id,
            expectedVersion: 2,
          }),
        ),
      ),
    ).toBe("LESSON_PLAN_SOURCE_EMPTY");
  });

  it("tab Chương trình: tóm tắt giáo án theo buổi + tổng quan lớp có phiên bản", async () => {
    const saved = await saveClassSyllabus(actor(), classId, {
      overview: "Khóa 24 buổi, mục tiêu A2.",
      expectedVersion: 0,
    });
    expect(saved.version).toBe(1);
    expect(
      codeOf(
        await rejects(() =>
          saveClassSyllabus(actor(), classId, {
            overview: "x",
            expectedVersion: 0,
          }),
        ),
      ),
    ).toBe("SYLLABUS_STALE");
    const program = await getProgram(actor(), classId);
    expect(program.syllabus).toMatchObject({
      hasDraft: true,
      visibility: "NEVER",
    });
    const filled = program.lessons.filter((item) => item.plan);
    expect(filled.length).toBeGreaterThan(0);
    expect(filled[0]!.plan).toMatchObject({ stepCount: expect.any(Number) });
    // Tóm tắt không mang ghi chú riêng.
    expect(JSON.stringify(program)).not.toContain("BÍ MẬT");
  });
});

describe("M04 chương trình — đồng bộ realtime", () => {
  it("đổi tên buổi (không sinh thông báo) vẫn báo giáo viên và học viên của lớp", async () => {
    const payloads: Array<{ u: string; id: string; k: string; c: string }> = [];
    const listener = listenChannels({
      channels: [REALTIME_CHANNEL],
      onNotify: (_channel, payload) => payloads.push(JSON.parse(payload)),
    });
    try {
      const started = Date.now();
      while (!listener.connected()) {
        if (Date.now() - started > 5000) throw new Error("LISTEN timeout");
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      const target = await lesson();
      await updateLesson(actor(), target.id, {
        expectedVersion: target.version,
        title: "Tên mới",
      });
      const mine = () =>
        payloads.filter(
          (row) => row.k === "schedule_changed" && row.id === classId,
        );
      const wait = Date.now();
      while (mine().length < 2 && Date.now() - wait < 5000)
        await new Promise((resolve) => setTimeout(resolve, 20));
      expect(new Set(mine().map((row) => row.u))).toEqual(
        new Set([teacher.userId, person.user.id]),
      );
      expect(mine().every((row) => row.c === "SYNC")).toBe(true);
    } finally {
      await listener.close();
    }
  });

  it("lưu giáo án chỉ báo giáo viên, học viên không nhận gì (không tạo thông báo)", async () => {
    const payloads: Array<{ u: string; id: string; k: string; c: string }> = [];
    const listener = listenChannels({
      channels: [REALTIME_CHANNEL],
      onNotify: (_channel, payload) => payloads.push(JSON.parse(payload)),
    });
    try {
      const started = Date.now();
      while (!listener.connected()) {
        if (Date.now() - started > 5000) throw new Error("LISTEN timeout");
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      const notifications = await owner.notification.count({
        where: { userId: person.user.id },
      });
      const target = await lesson();
      await saveLessonPlan(actor(), target.id, { ...plan, expectedVersion: 0 });
      const wait = Date.now();
      const mine = () =>
        payloads.filter(
          (row) => row.k.startsWith("program_") && row.id === classId,
        );
      while (mine().length < 1 && Date.now() - wait < 5000)
        await new Promise((resolve) => setTimeout(resolve, 20));
      await new Promise((resolve) => setTimeout(resolve, 200));
      expect(mine()).toEqual([
        {
          u: teacher.userId,
          id: classId,
          k: "program_draft_changed",
          c: "SYNC",
        },
      ]);
      expect(mine().every((row) => row.c === "SYNC")).toBe(true);
      // Tín hiệu đồng bộ không phải thông báo: chuông không có dòng mới.
      expect(
        await owner.notification.count({ where: { userId: person.user.id } }),
      ).toBe(notifications);
      // Lệnh lỗi (lệch phiên bản) bị rollback: không phát gì.
      payloads.length = 0;
      await rejects(() =>
        saveLessonPlan(actor(), target.id, { ...plan, expectedVersion: 0 }),
      );
      await new Promise((resolve) => setTimeout(resolve, 200));
      expect(mine()).toHaveLength(0);
    } finally {
      await listener.close();
    }
  });
});

describe("M04 mẫu giáo án", () => {
  it("lưu thành mẫu, dùng mẫu, sửa có phiên bản, xóa; tối đa 30 mẫu", async () => {
    const source = await lesson();
    await saveLessonPlan(actor(), source.id, { ...plan, expectedVersion: 0 });
    const template = await createPlanTemplate(actor(), {
      name: "Mẫu hỏi đường",
      fromLessonId: source.id,
    });
    expect(template).toMatchObject({ name: "Mẫu hỏi đường", stepCount: 2 });
    const target = await lesson();
    const applied = await applyPlanTemplate(actor(), target.id, {
      templateId: template.id,
      expectedVersion: 0,
    });
    expect(applied).toMatchObject({ title: plan.title, version: 1 });
    const renamed = await updatePlanTemplate(actor(), template.id, {
      name: "Mẫu mới",
      expectedVersion: template.version,
    });
    // Đổi tên không đụng nội dung mẫu.
    expect(renamed).toMatchObject({ name: "Mẫu mới", title: plan.title });
    expect(renamed.steps).toHaveLength(2);
    expect(
      codeOf(
        await rejects(() =>
          updatePlanTemplate(actor(), template.id, {
            name: "Lệch",
            expectedVersion: template.version,
          }),
        ),
      ),
    ).toBe("PLAN_TEMPLATE_STALE");
    // Workspace khác không thấy, không dùng được mẫu.
    expect((await listPlanTemplates(actor(other))).items).toHaveLength(0);
    const foreign = await lesson({ classId: otherClassId, who: other });
    expect(
      codeOf(
        await rejects(() =>
          applyPlanTemplate(actor(other), foreign.id, {
            templateId: template.id,
            expectedVersion: 0,
          }),
        ),
      ),
    ).toBe("PLAN_TEMPLATE_NOT_FOUND");
    await deletePlanTemplate(actor(), template.id);
    expect((await listPlanTemplates(actor())).items).toHaveLength(0);

    for (let i = 0; i < 30; i++)
      await createPlanTemplate(actor(), { name: `Mẫu ${i}`, title: `T${i}` });
    expect(
      codeOf(
        await rejects(() =>
          createPlanTemplate(actor(), { name: "Thứ 31", title: "x" }),
        ),
      ),
    ).toBe("PLAN_TEMPLATE_LIMIT");
    // Trigger chặn cả khi service bị vượt qua (lớp chặn cuối).
    const direct = await rejects(() =>
      teacherTransaction(actor(), { write: true }, ({ tx, workspaceId }) =>
        tx.lessonPlanTemplate.create({
          data: { workspaceId, name: "Lách", createdById: teacher.userId },
        }),
      ),
    );
    expect(String((direct as Error).message)).toContain(
      "M04_PLAN_TEMPLATE_LIMIT",
    );
    // owner là superuser local/CI nên bỏ qua RLS khi dọn.
    await owner.lessonPlanTemplate.deleteMany({
      where: { workspaceId: teacher.workspaceId },
    });
  });
});

describe("M04 chương trình — học viên và RLS", () => {
  it("học viên thấy buổi đã công bố lịch, chưa hủy, nhưng không thấy chữ nào của bản soạn (ADR 0015)", async () => {
    const published = await lesson();
    const draft = await lesson({ status: "DRAFT" });
    const cancelled = await lesson();
    for (const row of [published, draft, cancelled])
      await saveLessonPlan(actor(), row.id, { ...plan, expectedVersion: 0 });
    await owner.lesson.update({
      where: { id: cancelled.id },
      data: {
        status: "CANCELLED",
        cancelledAt: new Date(),
        cancelReason: "Thử",
      },
    });
    const mine = await getMyProgram(studentActor(), member.id);
    const seen = mine.lessons.map((item) => item.id);
    expect(seen).toContain(published.id);
    expect(seen).not.toContain(draft.id);
    expect(seen).not.toContain(cancelled.id);
    const item = mine.lessons.find((row) => row.id === published.id)!;
    expect(item.contentStatus).toBe("LOCKED");
    expect(mine.overview).toEqual({ visibility: "LOCKED" });
    for (const text of ["BÍ MẬT", plan.title, plan.content, "mục tiêu A2"])
      expect(JSON.stringify(mine)).not.toContain(text);
    // Hàm SQL cũ vẫn gọi được nhưng không trả chữ của bản soạn.
    const columns = await actorTransaction(
      studentActor(),
      (tx) =>
        tx.$queryRaw<Array<Record<string, unknown>>>`
        SELECT * FROM member_lesson_plans(${member.id})`,
    );
    expect(columns.length).toBeGreaterThan(0);
    expect(Object.keys(columns[0]!)).not.toContain("teacherNote");
    expect(JSON.stringify(columns)).not.toContain(plan.content);
    expect(
      columns.every(
        (row) =>
          row.hasPlan === false &&
          row.content === "" &&
          JSON.stringify(row.steps) === "[]",
      ),
    ).toBe(true);
  });

  it("học viên không có membership / giáo viên khác không đọc được", async () => {
    const outsider = await m03Student(owner, {
      workspaceId: other.workspaceId,
      suffix: `${suffix}ngoai`,
      name: "ngoai",
      code: `HVN${suffix}`,
    });
    expect(
      codeOf(
        await rejects(() =>
          getMyProgram(
            {
              id: outsider.user.id,
              email: outsider.user.email,
              role: "STUDENT",
              requestId: ids.requestId,
            },
            member.id,
          ),
        ),
      ),
    ).toBe("MEMBERSHIP_NOT_FOUND");
    const row = await lesson();
    await saveLessonPlan(actor(), row.id, { ...plan, expectedVersion: 0 });
    expect(
      codeOf(await rejects(() => getLessonPlan(actor(other), row.id))),
    ).toBe("LESSON_NOT_FOUND");
    expect(codeOf(await rejects(() => getProgram(actor(other), classId)))).toBe(
      "CLASS_NOT_FOUND",
    );
  });

  it("RLS FORCE: học viên/giáo viên khác không đọc trực tiếp các bảng", async () => {
    const counts = await actorTransaction(studentActor(), (tx) =>
      Promise.all([
        tx.lessonPlan.count(),
        tx.lessonPlanTemplate.count(),
        tx.classSyllabus.count(),
      ]),
    );
    expect(counts).toEqual([0, 0, 0]);
    const foreign = await teacherTransaction(actor(other), {}, ({ tx }) =>
      Promise.all([
        tx.lessonPlan.count({ where: { workspaceId: teacher.workspaceId } }),
        tx.classSyllabus.count({ where: { classId } }),
      ]),
    );
    expect(foreign).toEqual([0, 0]);
    const own = await teacherTransaction(actor(), {}, ({ tx }) =>
      tx.lessonPlan.count(),
    );
    expect(own).toBeGreaterThan(0);
    const flags = await owner.$queryRaw<
      Array<{
        relname: string;
        relrowsecurity: boolean;
        relforcerowsecurity: boolean;
      }>
    >`SELECT relname, relrowsecurity, relforcerowsecurity FROM pg_class
      WHERE relname IN ('LessonPlan', 'LessonPlanTemplate', 'ClassSyllabus')`;
    expect(flags).toHaveLength(3);
    for (const flag of flags) {
      expect(flag.relrowsecurity).toBe(true);
      expect(flag.relforcerowsecurity).toBe(true);
    }
  });

  it("thẻ Giáo án ở tab Nhận xét đọc từ LessonPlan", async () => {
    const row = await m03Lesson(owner, {
      workspaceId: teacher.workspaceId,
      classId,
      teacherId: teacher.userId,
      startsAt: new Date(Date.now() - DAY - slot++ * 3 * HOUR),
    });
    await saveLessonPlan(actor(), row.id, { ...plan, expectedVersion: 0 });
    const board = await getLessonFeedbackBoard(actor(), row.id);
    expect(board.lesson.plan).toMatchObject({
      title: plan.title,
      objectives: plan.objectives,
      steps: [
        { title: "Khởi động", minutes: 10 },
        { title: "Bài mới", minutes: 40 },
      ],
    });
    expect(JSON.stringify(board.lesson.plan)).not.toContain("BÍ MẬT");
  });
});

describe("Q07: migration chuyển Lesson.plan sang LessonPlan.content", () => {
  it("chạy đúng đoạn SQL của migration trên một cột plan dựng lại (rollback sau đó)", async () => {
    const sql = readFileSync(
      "backend/database/prisma/migrations/202612210001_m04_lesson_program/migration.sql",
      "utf8",
    );
    const start = sql.indexOf("-- --- 4.");
    const end = sql.indexOf("-- Projection lịch của học viên");
    expect(start).toBeGreaterThan(0);
    const block = sql
      .slice(start, end)
      .split("\n")
      .filter((line) => !line.trimStart().startsWith("--"))
      .join("\n");
    const statements = block
      .split(";")
      .map((part) => part.trim())
      .filter(Boolean);
    expect(statements.some((part) => part.startsWith("INSERT INTO"))).toBe(
      true,
    );
    const withPlan = await lesson();
    const blank = await lesson();
    const ROLLBACK = new Error("rollback");
    let copied: Array<{ lessonId: string; content: string; version: number }> =
      [];
    await owner
      .$transaction(async (tx) => {
        await tx.$executeRawUnsafe(
          `ALTER TABLE "Lesson" ADD COLUMN "plan" VARCHAR(5000)`,
        );
        await tx.$executeRawUnsafe(
          `UPDATE "Lesson" SET plan = CASE id WHEN $1 THEN 'Kế hoạch cũ\nDòng 2' WHEN $2 THEN '   ' END WHERE id IN ($1, $2)`,
          withPlan.id,
          blank.id,
        );
        for (const statement of statements)
          await tx.$executeRawUnsafe(statement);
        copied = await tx.$queryRawUnsafe(
          `SELECT "lessonId", content, version FROM "LessonPlan" WHERE "lessonId" IN ($1, $2)`,
          withPlan.id,
          blank.id,
        );
        throw ROLLBACK;
      })
      .catch((error) => {
        if (error !== ROLLBACK) throw error;
      });
    expect(copied).toEqual([
      { lessonId: withPlan.id, content: "Kế hoạch cũ\nDòng 2", version: 1 },
    ]);
    // Rollback: cột cũ không còn.
    const [column] = await owner.$queryRaw<Array<{ count: bigint }>>`
      SELECT count(*) FROM information_schema.columns
      WHERE table_name = 'Lesson' AND column_name = 'plan'`;
    expect(Number(column!.count)).toBe(0);
  });
});
