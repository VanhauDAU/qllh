import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { actorTransaction, db } from "@qllh/database";
import { listenChannels, REALTIME_CHANNEL } from "@qllh/database/listen";
import {
  cancelLesson,
  completeClass,
  completeLesson,
  completionPreview,
  copyLessonPlan,
  getClassSyllabus,
  getLessonPlan,
  getLessonPublicationHistory,
  getMyProgram,
  getMyProgramLesson,
  getProgram,
  getSyllabusPublicationHistory,
  previewProgramAction,
  programContentHash,
  provisionTeacher,
  reopenClass,
  reopenLesson,
  restoreLesson,
  runProgramAction,
  runProgramReleases,
  saveClassSyllabus,
  saveLessonPlan,
  teacherTransaction,
  updateLesson,
  updateProgramPolicy,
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
import { readStudentAssignment } from "../../backend/services/src/m05/submissions/read";
import { cleanupM04 } from "../support/m04-fixtures";
import { cleanupM05, m05Assignment } from "../support/m05-fixtures";
import {
  act,
  actSyllabus,
  preparedAction,
  programItem,
} from "../support/program-fixtures";

/*
 * Công bố chương trình (ADR 0015; m04-cong-bo-chuong-trinh-thiet-ke.md mục 12,
 * 14.2). Tên test ghi mã EX/AC tương ứng. Worker được gọi trực tiếp bằng
 * `runProgramReleases`; mốc đến hạn tạo bằng cách dời `dueAt` trong DB thay vì
 * chờ đồng hồ.
 */
const suffix = randomUUID().slice(0, 8);
const ids = fixtureIds(suffix);
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
type Who = { userId: string; workspaceId: string };
let teacher: Who;
let other: Who;
let classId = "";
let otherClassId = "";
type Person = Awaited<ReturnType<typeof m03Student>>;
let person: Person;
let member: { id: string };
let slot = 0;
let dueSlot = 0;

const actor = (who = teacher) => ({
  id: who.userId,
  role: "TEACHER" as const,
  requestId: ids.requestId,
});
const studentOf = (who: Person) => ({
  id: who.user.id,
  email: who.user.email,
  role: "STUDENT" as const,
  requestId: ids.requestId,
});
const student = () => studentOf(person);
const codeOf = (error: unknown) => (error as { code?: string }).code;
const reasonsOf = (error: unknown) => (error as { reasons?: string[] }).reasons;
async function rejects(work: () => Promise<unknown>) {
  try {
    await work();
  } catch (error) {
    return error;
  }
  throw new Error("expected rejection");
}

const SECRET = "BÍ MẬT-GHI-CHÚ";
const STEP_SECRET = "BÍ MẬT-ĐÁP-ÁN-BƯỚC";
const plan = (content = "Từ vựng: rẽ trái, rẽ phải.") => ({
  title: "Bài hỏi đường",
  objectives: "Hỏi đường bằng 5 mẫu câu.",
  steps: [{ title: "Khởi động", minutes: 10, note: STEP_SECRET }],
  content,
  preparation: "Bản đồ",
  studentNotes: "Học thuộc mẫu câu.",
  teacherNote: SECRET,
});

function lesson(
  options: {
    classId?: string;
    status?: "DRAFT" | "SCHEDULED" | "COMPLETED" | "CANCELLED";
    who?: Who;
    startsAt?: Date;
  } = {},
) {
  const who = options.who ?? teacher;
  return m03Lesson(owner, {
    workspaceId: who.workspaceId,
    classId: options.classId ?? classId,
    teacherId: who.userId,
    status: options.status,
    startsAt:
      options.startsAt ?? new Date(Date.now() + 10 * DAY + slot++ * 3 * HOUR),
  });
}
async function prepared(
  content?: string,
  options: Parameters<typeof lesson>[0] = {},
) {
  const row = await lesson(options);
  await saveLessonPlan(actor(options.who), row.id, {
    ...plan(content),
    expectedVersion: 0,
  });
  return row;
}
async function save(lessonId: string, content: string) {
  const { plan: current } = await getLessonPlan(actor(), lessonId);
  return saveLessonPlan(actor(), lessonId, {
    ...plan(content),
    expectedVersion: current.version,
  });
}
const before = (offsetMinutes = 1440) =>
  ({ mode: "BEFORE_START", offsetMinutes }) as const;
const pendingOf = (lessonId: string) =>
  owner.lessonPlanRelease.findFirst({
    where: { lessonId, status: "PENDING" },
  });
/**
 * Đưa lịch chờ về quá khứ. Mốc tương đối tính từ giờ học nên dời cả buổi; mốc
 * cố định là bất biến nên tắt trigger trong phiên này.
 */
async function makeDue(lessonId: string) {
  const row = (await pendingOf(lessonId))!;
  await owner.$transaction(async (tx) => {
    await tx.$executeRaw`SET LOCAL session_replication_role = replica`;
    // Mỗi lần một mốc khác nhau, rất xa, để không trùng giờ buổi khác.
    const past = new Date(Date.now() - 400 * DAY - dueSlot++ * 29 * HOUR);
    if (row.mode === "BEFORE_START" || row.mode === "AT_START") {
      const startsAt = new Date(
        past.getTime() + (row.offsetMinutes ?? 0) * 60_000,
      );
      await tx.lesson.update({
        where: { id: lessonId },
        data: { startsAt, endsAt: new Date(startsAt.getTime() + 90 * 60_000) },
      });
    }
    await tx.lessonPlanRelease.update({
      where: { id: row.id },
      data: {
        dueAt: past,
        nextAttemptAt: past,
        ...(row.mode === "FIXED_TIME" ? { fixedAt: past } : {}),
      },
    });
  });
  return row;
}
const tick = (hooks = {}) => runProgramReleases(ids.requestId, hooks);
const seen = (lessonId: string) =>
  getMyProgramLesson(student(), member.id, lessonId);
const stateOf = async (lessonId: string) =>
  (await getLessonPlan(actor(), lessonId)).publication;

async function newClass(tag: string, who = teacher) {
  const row = await m03Class(owner, {
    workspaceId: who.workspaceId,
    teacherId: who.userId,
    tag: `${suffix}${tag}`,
  });
  return row.id;
}

beforeAll(async () => {
  const admin = {
    id: await fixtureAdmin(suffix),
    role: "ADMIN" as const,
    requestId: ids.requestId,
  };
  const provision = (name: string, digit: number) =>
    provisionTeacher(admin, {
      name: `Giáo viên ${name} ${suffix}`,
      email: ids.email(name),
      phoneE164: `+84${digit}${Date.now().toString().slice(-8)}`,
      workspaceName: `M04 publish ${name} ${suffix}`,
      workspaceSlug: `it-pub-${name}-${suffix}`,
    });
  teacher = await provision("pub", 9);
  other = await provision("pub-o", 8);
  classId = await newClass("a");
  otherClassId = await newClass("b", other);
  person = await m03Student(owner, {
    workspaceId: teacher.workspaceId,
    suffix: `${suffix}hv`,
    name: "pub",
    code: `HVC${suffix}`,
  });
  member = await m03Membership(owner, {
    workspaceId: teacher.workspaceId,
    classId,
    studentId: person.student.id,
    joinedAt: new Date("2026-01-01T00:00:00Z"),
  });
});
afterAll(async () => {
  await cleanupM05(owner, [teacher.workspaceId, other.workspaceId]);
  await cleanupM04(owner, [teacher.workspaceId, other.workspaceId]);
  await cleanupFixtures(suffix);
  await owner.$disconnect();
  await db.$disconnect();
});

describe("Bản soạn không lộ", () => {
  it("AC01/EX01: tự lưu 20 buổi đã công bố lịch không mở nội dung nào", async () => {
    const rows = [];
    for (let i = 0; i < 20; i++) rows.push(await prepared(`NHÁP-${i}-KÍN`));
    const mine = await getMyProgram(student(), member.id);
    const byId = new Map(mine.lessons.map((row) => [row.id, row]));
    for (const row of rows)
      expect(byId.get(row.id)).toMatchObject({ contentStatus: "LOCKED" });
    const text = JSON.stringify(mine);
    expect(text).not.toContain("KÍN");
    // EX60: tiêu đề nháp không lọt ra lộ trình.
    expect(text).not.toContain(plan().title);
    const detail = await seen(rows[0]!.id);
    expect(detail).not.toHaveProperty("content");
    expect(JSON.stringify(detail)).not.toContain("KÍN");
    expect(
      await owner.lessonPlanPublication.count({
        where: { lessonId: { in: rows.map((row) => row.id) } },
      }),
    ).toBe(0);
  });

  it("AC13: học viên không SELECT trực tiếp được bảng mới nào", async () => {
    const row = await prepared("Bản mở");
    await act(actor(), classId, row.id, "PUBLISH_NOW");
    const counts = await actorTransaction(student(), (tx) =>
      Promise.all([
        tx.lessonPlanPublication.count(),
        tx.lessonPlanPublicRevision.count(),
        tx.lessonPlanRelease.count(),
        tx.classSyllabusPublication.count(),
        tx.classSyllabusPublicRevision.count(),
        tx.classProgramPolicy.count(),
      ]),
    );
    expect(counts).toEqual([0, 0, 0, 0, 0, 0]);
    const foreign = await teacherTransaction(
      actor(other),
      { write: false },
      ({ tx }) =>
        tx.lessonPlanPublicRevision.count({ where: { lessonId: row.id } }),
    );
    expect(foreign).toBe(0);
    const flags = await owner.$queryRaw<Array<{ ok: boolean }>>`
      SELECT relrowsecurity AND relforcerowsecurity AS ok FROM pg_class
      WHERE relname IN ('ClassProgramPolicy', 'LessonPlanPublication', 'LessonPlanPublicRevision',
        'LessonPlanRelease', 'ClassSyllabusPublication', 'ClassSyllabusPublicRevision')`;
    expect(flags).toHaveLength(6);
    expect(flags.every((flag) => flag.ok)).toBe(true);
  });
});

describe("Công bố ngay", () => {
  it("AC03: chỉ năm trường công khai; không có bước dạy, ghi chú riêng ở API và SQL", async () => {
    const row = await prepared();
    await act(actor(), classId, row.id, "PUBLISH_NOW");
    const detail = await seen(row.id);
    expect(detail.contentStatus).toBe("OPEN");
    expect(Object.keys(detail.content!).sort()).toEqual([
      "content",
      "objectives",
      "preparation",
      "studentNotes",
      "title",
    ]);
    const sql = await actorTransaction(student(), (tx) =>
      Promise.all([
        tx.$queryRaw`SELECT * FROM member_lesson_plans(${member.id})`,
        tx.$queryRaw`SELECT * FROM member_program(${member.id})`,
        tx.$queryRaw`SELECT * FROM member_program_lesson(${member.id}, ${row.id})`,
      ]),
    );
    for (const payload of [
      detail,
      await getMyProgram(student(), member.id),
      sql,
    ]) {
      const text = JSON.stringify(payload);
      expect(text).not.toContain(SECRET);
      expect(text).not.toContain(STEP_SECRET);
    }
    const revision = await owner.lessonPlanPublicRevision.findFirstOrThrow({
      where: { lessonId: row.id },
    });
    expect(Object.keys(revision)).not.toContain("steps");
    expect(Object.keys(revision)).not.toContain("teacherNote");
  });

  it("AC05/EX07: sửa sau công bố giữ bản cũ; cập nhật tạo bản 2", async () => {
    const row = await prepared("Bản một");
    await act(actor(), classId, row.id, "PUBLISH_NOW");
    await save(row.id, "Bản hai");
    expect((await seen(row.id)).content!.content).toBe("Bản một");
    expect(await stateOf(row.id)).toMatchObject({
      visibility: "VISIBLE",
      revisionNo: 1,
      hasUnpublishedChanges: true,
    });
    const result = await act(actor(), classId, row.id, "PUBLISH_NOW");
    expect(result.items[0]).toMatchObject({ revisionNo: 2, unchanged: false });
    expect((await seen(row.id)).content!.content).toBe("Bản hai");
    // Bản 1 vẫn còn nguyên trong lịch sử.
    const first = await owner.lessonPlanPublicRevision.findFirstOrThrow({
      where: { lessonId: row.id, revisionNo: 1 },
    });
    expect(first.content).toBe("Bản một");
  });

  it("EX14/EX62: chỉ sửa phần riêng không báo thay đổi và công bố lại là no-op", async () => {
    const row = await prepared("Không đổi");
    await act(actor(), classId, row.id, "PUBLISH_NOW");
    await saveLessonPlan(actor(), row.id, {
      ...plan("  Không đổi\r\n"),
      teacherNote: "Ghi chú riêng mới",
      steps: [],
      expectedVersion: 1,
    });
    const state = await stateOf(row.id);
    expect(state.hasUnpublishedChanges).toBe(false);
    const program = await getProgram(actor(), classId);
    expect(
      program.lessons.find((item) => item.id === row.id)!.publication,
    ).toMatchObject({ hasUnpublishedChanges: false, visibility: "VISIBLE" });
    const result = await act(actor(), classId, row.id, "PUBLISH_NOW");
    expect(result).toMatchObject({ changed: 0, unchanged: 1 });
    expect((await stateOf(row.id)).version).toBe(state.version);
    expect(
      await owner.lessonPlanPublicRevision.count({
        where: { lessonId: row.id },
      }),
    ).toBe(1);
  });

  it("EX15/EX16: trường công khai trống bị chặn; xóa hết chữ không gỡ bản đang mở", async () => {
    const row = await lesson();
    await saveLessonPlan(actor(), row.id, {
      ...plan(""),
      title: " ",
      objectives: "\n",
      preparation: "",
      studentNotes: "　",
      expectedVersion: 0,
    });
    expect(
      reasonsOf(
        await rejects(() => act(actor(), classId, row.id, "PUBLISH_NOW")),
      ),
    ).toEqual(["EMPTY_PUBLIC_CONTENT"]);
    const open = await prepared("Đang mở");
    await act(actor(), classId, open.id, "PUBLISH_NOW");
    await saveLessonPlan(actor(), open.id, {
      teacherNote: "chỉ còn ghi chú",
      expectedVersion: 1,
    });
    expect((await seen(open.id)).content!.content).toBe("Đang mở");
  });

  it("EX17/EX18: buổi chưa công bố lịch, buổi hủy, lớp nháp đều không công bố được", async () => {
    const draft = await prepared("x", { status: "DRAFT" });
    const cancelled = await lesson({ status: "CANCELLED" });
    const draftClass = await newClass("n");
    const inDraftClass = await prepared("x", { classId: draftClass });
    await owner.classroom.update({
      where: { id: draftClass },
      data: { status: "DRAFT" },
    });
    const reasons = async (klass: string, id: string) =>
      (await preparedAction(actor(), klass, [id], "PUBLISH_NOW")).preview
        .items[0]!.reasons;
    expect(await reasons(classId, draft.id)).toEqual(["LESSON_NOT_PUBLISHED"]);
    expect(await reasons(classId, cancelled.id)).toContain("LESSON_CANCELLED");
    expect(await reasons(draftClass, inDraftClass.id)).toEqual([
      "CLASS_NOT_ACTIVE",
    ]);
    await saveClassSyllabus(actor(), draftClass, {
      overview: "Nháp lớp",
      expectedVersion: 0,
    });
    expect(
      reasonsOf(
        await rejects(() => actSyllabus(actor(), draftClass, "PUBLISH_NOW")),
      ),
    ).toEqual(["CLASS_NOT_ACTIVE"]);
  });

  it("AC04/EX06: cùng Idempotency-Key trả cùng kết quả kể cả khi token đã hết hạn; khác nội dung bị từ chối", async () => {
    const row = await prepared("Một lần");
    const { body, preview } = await preparedAction(
      actor(),
      classId,
      [row.id],
      "PUBLISH_NOW",
    );
    const key = randomUUID();
    const request = { ...body, previewToken: preview.previewToken! };
    const first = await runProgramAction(actor(), classId, request, {
      idempotencyKey: key,
    });
    const replay = await runProgramAction(
      actor(),
      classId,
      { ...request, previewToken: "1.x" },
      { idempotencyKey: key },
    );
    expect(replay).toEqual(first);
    expect(
      await owner.lessonPlanPublicRevision.count({
        where: { lessonId: row.id },
      }),
    ).toBe(1);
    expect(
      codeOf(
        await rejects(() =>
          runProgramAction(
            actor(),
            classId,
            { ...request, replacePending: true },
            { idempotencyKey: key },
          ),
        ),
      ),
    ).toBe("IDEMPOTENCY_CONFLICT");
  });

  it("EX04: máy khác lưu bản mới sau khi xem trước → từ chối, không công bố bản mới", async () => {
    const row = await prepared("Đã xem");
    const { body, preview } = await preparedAction(
      actor(),
      classId,
      [row.id],
      "PUBLISH_NOW",
    );
    await save(row.id, "Chưa ai xem");
    const error = await rejects(() =>
      runProgramAction(actor(), classId, {
        ...body,
        previewToken: preview.previewToken,
      }),
    );
    expect(codeOf(error)).toBe("LESSON_PLAN_STALE");
    expect((await seen(row.id)).contentStatus).toBe("LOCKED");
  });

  it("EX50/EX63: token sửa, hết hạn hoặc dùng cho việc khác đều bị từ chối", async () => {
    const row = await prepared("Token");
    const { body, preview } = await preparedAction(
      actor(),
      classId,
      [row.id],
      "PUBLISH_NOW",
    );
    const [time, signature] = preview.previewToken!.split(".") as [
      string,
      string,
    ];
    const run = (previewToken: string, extra = {}) =>
      rejects(() =>
        runProgramAction(actor(), classId, { ...body, previewToken, ...extra }),
      );
    expect(codeOf(await run(`${time}.${"A".repeat(signature.length)}`))).toBe(
      "PROGRAM_PREVIEW_MISMATCH",
    );
    // Kéo dài hạn làm sai chữ ký.
    const later = (Date.now() + DAY).toString(36);
    expect(codeOf(await run(`${later}.${signature}`))).toBe(
      "PROGRAM_PREVIEW_MISMATCH",
    );
    expect(
      codeOf(await run(`${(Date.now() - 1000).toString(36)}.${signature}`)),
    ).toBe("PROGRAM_PREVIEW_EXPIRED");
    // Token của "công bố ngay" không dùng được để hẹn.
    expect(
      codeOf(
        await run(preview.previewToken!, {
          action: "SCHEDULE",
          release: before(),
        }),
      ),
    ).toBe("PROGRAM_PREVIEW_MISMATCH");
    expect((await seen(row.id)).contentStatus).toBe("LOCKED");
  });

  it("EX42: giáo viên khác không chạm được buổi/lớp/bản chốt; FK chặn bản của buổi khác", async () => {
    const mine = await prepared("Của tôi");
    await act(actor(), classId, mine.id, "PUBLISH_NOW");
    const item = await programItem(actor(), mine.id);
    for (const klass of [classId, otherClassId])
      expect(
        codeOf(
          await rejects(() =>
            previewProgramAction(actor(other), klass, {
              action: "PUBLISH_NOW",
              items: [item],
            }),
          ),
        ),
      ).toMatch(/^(CLASS|LESSON)_NOT_FOUND$/);
    const revision = await owner.lessonPlanPublicRevision.findFirstOrThrow({
      where: { lessonId: mine.id },
    });
    const foreign = await prepared("Khác", {
      classId: otherClassId,
      who: other,
    });
    await act(actor(other), otherClassId, foreign.id, "PUBLISH_NOW");
    expect(
      codeOf(
        await rejects(() =>
          getLessonPublicationHistory(actor(other), foreign.id, {
            revisionId: revision.id,
          }),
        ),
      ),
    ).toBe("VERSION_NOT_FOUND");
    await expect(
      owner.lessonPlanPublication.update({
        where: { lessonId: foreign.id },
        data: { currentRevisionId: revision.id },
      }),
    ).rejects.toThrow();
  });

  it("Bản chốt bất biến; yêu cầu đã kết thúc không mở lại; tối đa một lịch chờ", async () => {
    const row = await prepared("Bất biến");
    await act(actor(), classId, row.id, "PUBLISH_NOW");
    await expect(
      owner.lessonPlanPublicRevision.updateMany({
        where: { lessonId: row.id },
        data: { content: "Sửa lén" },
      }),
    ).rejects.toThrow(/M04_PROGRAM_REVISION_IMMUTABLE/);
    await save(row.id, "Bất biến 2");
    await act(actor(), classId, row.id, "SCHEDULE", { release: before() });
    const release = (await pendingOf(row.id))!;
    await expect(
      owner.lessonPlanRelease.create({
        data: {
          workspaceId: release.workspaceId,
          lessonId: row.id,
          revisionId: release.revisionId,
          mode: "AT_START",
          dueAt: new Date(),
          requestedById: teacher.userId,
        },
      }),
    ).rejects.toThrow();
    await act(actor(), classId, row.id, "CANCEL_PENDING");
    await expect(
      owner.lessonPlanRelease.update({
        where: { id: release.id },
        data: { status: "PENDING", finishedAt: null },
      }),
    ).rejects.toThrow(/M04_PROGRAM_RELEASE_FINISHED/);
  });

  it("Mã băm TypeScript và SQL giống nhau với khoảng trắng và chữ Trung", async () => {
    const samples = [
      ["", "", "", "", ""],
      [" Bài 1 ", "a\r\nb\rc", "你好\n\n 世界 ", " x　", "﻿y "],
      ["1:2", ":", "\t\v\f", "🙂", "é"],
    ];
    for (const [
      title,
      objectives,
      content,
      preparation,
      studentNotes,
    ] of samples) {
      const [row] = await owner.$queryRaw<Array<{ hash: string }>>`
        SELECT m04_public_hash(${title}, ${objectives}, ${content}, ${preparation}, ${studentNotes}) AS hash`;
      expect(row!.hash).toBe(
        programContentHash({
          title: title!,
          objectives: objectives!,
          content: content!,
          preparation: preparation!,
          studentNotes: studentNotes!,
        }),
      );
    }
  });
});

describe("Hẹn công bố", () => {
  it("AC06/EX07: hẹn ghim bản đã chốt; sửa sau đó không vào bản được mở", async () => {
    const row = await prepared("Bản hẹn V1");
    const result = await act(actor(), classId, row.id, "SCHEDULE", {
      release: before(),
    });
    expect(result.items[0]!.pending).toMatchObject({
      mode: "BEFORE_START",
      dueAt: new Date(row.startsAt.getTime() - DAY).toISOString(),
    });
    expect(await seen(row.id)).toMatchObject({ contentStatus: "SCHEDULED" });
    await save(row.id, "Sửa V2 sau hẹn");
    expect((await stateOf(row.id)).pending).toMatchObject({
      revisionNo: 1,
      differsFromDraft: true,
    });
    expect((await tick()).PUBLISHED).toBe(0);
    await makeDue(row.id);
    // Qua mốc mà worker chưa chạy: chưa mở.
    expect((await seen(row.id)).contentStatus).toBe("WAITING_PROCESSING");
    expect((await tick()).PUBLISHED).toBe(1);
    const open = await seen(row.id);
    expect(open.content!.content).toBe("Bản hẹn V1");
    expect(await stateOf(row.id)).toMatchObject({
      hasUnpublishedChanges: true,
      pending: null,
    });
    // Chạy lại không đổi gì.
    const version = (await stateOf(row.id)).version;
    await tick();
    expect((await stateOf(row.id)).version).toBe(version);
  });

  it("EX08/EX61: đang mở V1, hẹn V2: học viên vẫn đọc V1 và không biết có lịch", async () => {
    const row = await prepared("V1 mở");
    await act(actor(), classId, row.id, "PUBLISH_NOW");
    await save(row.id, "V2 hẹn");
    await act(actor(), classId, row.id, "SCHEDULE", {
      release: { mode: "AT_START" },
    });
    const mine = await seen(row.id);
    expect(mine).toMatchObject({ contentStatus: "OPEN" });
    expect(mine).not.toHaveProperty("releaseAt");
    expect(mine.content!.content).toBe("V1 mở");
    const listed = (await getMyProgram(student(), member.id)).lessons.find(
      (item) => item.id === row.id,
    )!;
    expect(listed).not.toHaveProperty("releaseAt");
    await makeDue(row.id);
    await tick();
    expect((await seen(row.id)).content!.content).toBe("V2 hẹn");
  });

  it("EX09/EX10: đổi giờ giữ bản đã chốt; thay nội dung chốt bản mới, lịch cũ SUPERSEDED", async () => {
    const row = await prepared("Chốt A");
    await act(actor(), classId, row.id, "SCHEDULE", { release: before(60) });
    const first = (await pendingOf(row.id))!;
    await save(row.id, "Nháp B");
    await act(actor(), classId, row.id, "RESCHEDULE", {
      release: { mode: "AT_START" },
    });
    const second = (await pendingOf(row.id))!;
    expect(second).toMatchObject({
      revisionId: first.revisionId,
      mode: "AT_START",
      dueAt: row.startsAt,
    });
    await act(actor(), classId, row.id, "REPLACE_PENDING_CONTENT");
    const third = (await pendingOf(row.id))!;
    expect(third.mode).toBe("AT_START");
    expect(third.revisionId).not.toBe(second.revisionId);
    const statuses = await owner.lessonPlanRelease.findMany({
      where: { lessonId: row.id },
      orderBy: { createdAt: "asc" },
      select: { status: true },
    });
    expect(statuses.map((item) => item.status)).toEqual([
      "SUPERSEDED",
      "SUPERSEDED",
      "PENDING",
    ]);
    // Có lịch chờ: hẹn mới hoặc công bố ngay phải xác nhận thay lịch.
    for (const action of ["SCHEDULE", "PUBLISH_NOW"] as const)
      expect(
        reasonsOf(
          await rejects(() =>
            act(
              actor(),
              classId,
              row.id,
              action,
              action === "SCHEDULE" ? { release: before(60) } : {},
            ),
          ),
        ),
      ).toEqual(["PENDING_EXISTS"]);
    await act(actor(), classId, row.id, "PUBLISH_NOW", {
      replacePending: true,
    });
    expect(await pendingOf(row.id)).toBeNull();
    expect((await seen(row.id)).content!.content).toBe("Nháp B");
  });

  it("AC07/EX21/EX22/EX23: mốc cố định theo giờ lớp, DST phải chọn, mốc đã qua bị chặn", async () => {
    const ny = await newClass("ny");
    await owner.classroom.update({
      where: { id: ny },
      data: { timezone: "America/New_York" },
    });
    const row = await prepared("NY", {
      classId: ny,
      startsAt: new Date("2027-12-01T15:00:00Z"),
    });
    const fixed = (
      localDate: string,
      localTime: string,
      dstChoice?: "SHIFT_FORWARD" | "EARLIER" | "LATER",
    ) => ({
      release: { mode: "FIXED_TIME" as const, localDate, localTime, dstChoice },
    });
    const dueFor = async (release: ReturnType<typeof fixed>) =>
      (
        await preparedAction(actor(), ny, [row.id], "SCHEDULE", release)
      ).preview.items[0]!.dueAt?.toISOString();
    // 14/03/2027 02:30 không tồn tại; 07/11/2027 01:30 lặp hai lần.
    for (const [date, time, kind] of [
      ["2027-03-14", "02:30", "GAP"],
      ["2027-11-07", "01:30", "OVERLAP"],
    ] as const)
      expect(await rejects(() => dueFor(fixed(date, time)))).toMatchObject({
        code: "DST_CHOICE_REQUIRED",
        details: { kind },
      });
    expect(await dueFor(fixed("2027-03-14", "02:30", "SHIFT_FORWARD"))).toBe(
      "2027-03-14T07:30:00.000Z",
    );
    expect(await dueFor(fixed("2027-11-07", "01:30", "EARLIER"))).toBe(
      "2027-11-07T05:30:00.000Z",
    );
    expect(await dueFor(fixed("2027-11-07", "01:30", "LATER"))).toBe(
      "2027-11-07T06:30:00.000Z",
    );
    const past = await preparedAction(
      actor(),
      ny,
      [row.id],
      "SCHEDULE",
      fixed("2026-01-01", "08:00"),
    );
    expect(past.preview).toMatchObject({ eligible: false, previewToken: null });
    expect(past.preview.items[0]!.reasons).toEqual(["TIME_PASSED"]);
    // Đổi giờ buổi không dời mốc cố định.
    await act(actor(), ny, row.id, "SCHEDULE", fixed("2027-06-01", "08:00"));
    const { lesson: current } = await getLessonPlan(actor(), row.id);
    await updateLesson(actor(), row.id, {
      expectedVersion: current.version,
      localDate: "2027-12-05",
      startLocal: "10:00",
    });
    expect((await pendingOf(row.id))!.dueAt!.toISOString()).toBe(
      "2027-06-01T12:00:00.000Z",
    );
  });

  it("EX19/EX20: đổi giờ buổi tính lại mốc tương đối và báo trước số lịch đến hạn ngay", async () => {
    const row = await prepared("Đổi giờ", {
      startsAt: new Date(Date.now() + 40 * DAY),
    });
    await act(actor(), classId, row.id, "SCHEDULE", { release: before() });
    const local = (days: number) =>
      new Date(Date.now() + days * DAY).toISOString().slice(0, 10);
    const move = async (days: number, dryRun = false) => {
      const { lesson: current } = await getLessonPlan(actor(), row.id);
      return updateLesson(actor(), row.id, {
        expectedVersion: current.version,
        localDate: local(days),
        startLocal: "05:00",
        reason: "Đổi lịch thử",
        dryRun,
      });
    };
    const versionBefore = (await stateOf(row.id)).version;
    expect(await move(50, true)).toMatchObject({
      dryRun: true,
      impact: { programReleasesDueNow: 0 },
    });
    await move(50);
    const later = await owner.lesson.findUniqueOrThrow({
      where: { id: row.id },
    });
    expect((await pendingOf(row.id))!.dueAt!.getTime()).toBe(
      later.startsAt.getTime() - DAY,
    );
    expect((await stateOf(row.id)).version).toBe(versionBefore + 1);
    // Dời về gần: mốc "trước 24 giờ" đã qua.
    expect(await move(1, true)).toMatchObject({
      impact: {
        programReleasesDueNow:
          new Date(`${local(1)}T05:00:00+07:00`).getTime() - DAY <= Date.now()
            ? 1
            : 0,
      },
    });
  });

  it("EX24–EX27: ON_COMPLETION chờ buổi hoàn thành thật; mở lại trước lượt chạy thì chờ tiếp", async () => {
    const row = await prepared("Sau buổi", {
      startsAt: new Date(Date.now() - 3 * DAY - slot++ * 3 * HOUR),
    });
    await act(actor(), classId, row.id, "SCHEDULE", {
      release: { mode: "ON_COMPLETION" },
    });
    // Đã quá giờ kết thúc nhưng chưa hoàn thành.
    expect((await seen(row.id)).contentStatus).toBe("WAITING_COMPLETION");
    expect((await tick()).PUBLISHED).toBe(0);
    const versionOf = async () =>
      (await getLessonPlan(actor(), row.id)).lesson.version;
    await completeLesson(actor(), row.id, {
      expectedVersion: await versionOf(),
    });
    expect((await pendingOf(row.id))!.dueAt).not.toBeNull();
    await reopenLesson(actor(), row.id, {
      expectedVersion: await versionOf(),
      reason: "Bấm nhầm",
    });
    expect((await pendingOf(row.id))!.dueAt).toBeNull();
    expect((await tick()).PUBLISHED).toBe(0);
    await completeLesson(actor(), row.id, {
      expectedVersion: await versionOf(),
    });
    expect((await tick()).PUBLISHED).toBe(1);
    await reopenLesson(actor(), row.id, {
      expectedVersion: await versionOf(),
      reason: "Sửa",
    });
    expect((await seen(row.id)).contentStatus).toBe("OPEN");
    // EX24: buổi đã hoàn thành mà chọn "sau khi hoàn thành".
    const done = await prepared("Đã xong", {
      status: "COMPLETED",
      startsAt: new Date(Date.now() - 5 * DAY - slot++ * 3 * HOUR),
    });
    expect(
      reasonsOf(
        await rejects(() =>
          act(actor(), classId, done.id, "SCHEDULE", {
            release: { mode: "ON_COMPLETION" },
          }),
        ),
      ),
    ).toEqual(["TIME_PASSED"]);
  });
});

describe("Ẩn, hiện lại, hủy hẹn", () => {
  it("EX11–EX13/EX45: hủy hẹn giữ bản mở; ẩn hủy cả lịch; hiện lại dùng bản cũ", async () => {
    const row = await prepared("Bản cũ");
    await act(actor(), classId, row.id, "PUBLISH_NOW");
    await save(row.id, "Bản mới");
    await act(actor(), classId, row.id, "SCHEDULE", { release: before() });
    await act(actor(), classId, row.id, "CANCEL_PENDING");
    expect((await seen(row.id)).content!.content).toBe("Bản cũ");
    await act(actor(), classId, row.id, "SCHEDULE", { release: before() });
    await act(actor(), classId, row.id, "HIDE");
    expect(await pendingOf(row.id)).toBeNull();
    const hidden = await seen(row.id);
    expect(hidden.contentStatus).toBe("LOCKED");
    expect(JSON.stringify(hidden)).not.toContain("Bản cũ");
    await act(actor(), classId, row.id, "SHOW_EXISTING");
    expect((await seen(row.id)).content!.content).toBe("Bản cũ");
    expect(
      reasonsOf(
        await rejects(() => act(actor(), classId, row.id, "CANCEL_PENDING")),
      ),
    ).toEqual(["NO_PENDING"]);
    const never = await prepared("Chưa từng");
    for (const action of ["HIDE", "SHOW_EXISTING"] as const)
      expect(
        reasonsOf(await rejects(() => act(actor(), classId, never.id, action))),
      ).toEqual(["NO_PUBLICATION"]);
  });

  it("EX11: worker mở trước khi xác nhận hủy → trả lệch phiên bản, không tự ẩn", async () => {
    const row = await prepared("Mở trước");
    await act(actor(), classId, row.id, "SCHEDULE", { release: before() });
    const { body, preview } = await preparedAction(
      actor(),
      classId,
      [row.id],
      "CANCEL_PENDING",
    );
    await makeDue(row.id);
    await tick();
    const error = await rejects(() =>
      runProgramAction(actor(), classId, {
        ...body,
        previewToken: preview.previewToken,
      }),
    );
    expect(error).toMatchObject({
      code: "PROGRAM_PUBLICATION_STALE",
      details: { items: [{ lessonId: row.id, visibility: "VISIBLE" }] },
    });
    expect((await seen(row.id)).contentStatus).toBe("OPEN");
  });

  it("AC09/EX28–EX30: hủy buổi hủy lịch và ẩn; khôi phục hiện lại bản cũ, không hồi sinh lịch", async () => {
    const open = await prepared("Đang mở trước hủy");
    const hidden = await prepared("Đã ẩn trước hủy");
    for (const row of [open, hidden])
      await act(actor(), classId, row.id, "PUBLISH_NOW");
    await act(actor(), classId, hidden.id, "HIDE");
    await save(open.id, "Bản hẹn bị hủy");
    await act(actor(), classId, open.id, "SCHEDULE", { release: before() });
    const version = async (id: string) =>
      (await getLessonPlan(actor(), id)).lesson.version;
    for (const row of [open, hidden])
      await cancelLesson(actor(), row.id, {
        expectedVersion: await version(row.id),
        reason: "Nghỉ lễ",
      });
    expect(await stateOf(open.id)).toMatchObject({
      pending: null,
      issue: { status: "CANCELLED", reasonCode: "LESSON_CANCELLED" },
    });
    expect(codeOf(await rejects(() => seen(open.id)))).toBe("LESSON_NOT_FOUND");
    for (const row of [open, hidden])
      await restoreLesson(actor(), row.id, {
        expectedVersion: await version(row.id),
        reason: "Học lại",
      });
    expect((await seen(open.id)).content!.content).toBe("Đang mở trước hủy");
    expect((await seen(hidden.id)).contentStatus).toBe("LOCKED");
    expect(await pendingOf(open.id)).toBeNull();
  });
});

describe("Hàng loạt", () => {
  it("AC10/EX48/EX49/EX66: cả lô hoặc không; chặn trùng và quá 50; mốc theo từng buổi", async () => {
    const rows = [
      await prepared("L1"),
      await prepared("L2"),
      await prepared("L3"),
    ];
    const idsOf = rows.map((row) => row.id);
    const { body, preview } = await preparedAction(
      actor(),
      classId,
      idsOf,
      "SCHEDULE",
      { release: before(60) },
    );
    expect(preview.items.map((item) => item.dueAt!.getTime())).toEqual(
      rows.map((row) => row.startsAt.getTime() - HOUR),
    );
    // Hàng loạt chỉ trả trích đoạn.
    expect(preview.items.every((item) => item.publicPreview === null)).toBe(
      true,
    );
    await save(idsOf[1]!, "L2 sửa");
    const error = await rejects(() =>
      runProgramAction(actor(), classId, {
        ...body,
        previewToken: preview.previewToken,
      }),
    );
    expect(error).toMatchObject({
      code: "LESSON_PLAN_STALE",
      details: { items: [{ lessonId: idsOf[1] }] },
    });
    expect(
      await owner.lessonPlanRelease.count({
        where: { lessonId: { in: idsOf } },
      }),
    ).toBe(0);
    const result = await act(actor(), classId, idsOf, "SCHEDULE", {
      release: before(60),
    });
    expect(result).toMatchObject({ changed: 3, unchanged: 0 });
    const item = await programItem(actor(), idsOf[0]!);
    for (const items of [
      [item, item],
      Array.from({ length: 51 }, (_, i) => ({ ...item, lessonId: `x${i}` })),
      [],
    ])
      expect(
        codeOf(
          await rejects(() =>
            previewProgramAction(actor(), classId, {
              action: "CANCEL_PENDING",
              items,
            }),
          ),
        ),
      ).toBe("PROGRAM_BATCH_INVALID");
    // F08.4: một buổi không đổi không làm hỏng cả lô.
    await act(actor(), classId, idsOf[0]!, "PUBLISH_NOW", {
      replacePending: true,
    });
    expect(
      await act(actor(), classId, idsOf, "PUBLISH_NOW", {
        replacePending: true,
      }),
    ).toMatchObject({ changed: 2, unchanged: 1 });
  });

  it("50 buổi trong một lệnh chạy dưới 2 giây", async () => {
    const klass = await newClass("lot");
    const rows = [];
    for (let i = 0; i < 50; i++)
      rows.push(await prepared(`Lô ${i}`, { classId: klass }));
    const { body, preview } = await preparedAction(
      actor(),
      klass,
      rows.map((row) => row.id),
      "PUBLISH_NOW",
    );
    const started = Date.now();
    const result = await runProgramAction(actor(), klass, {
      ...body,
      previewToken: preview.previewToken,
    });
    const elapsed = Date.now() - started;
    expect(result.changed).toBe(50);
    expect(elapsed).toBeLessThan(2000);
  });
});

describe("Worker", () => {
  it("AC08/EX36/EX37: lỗi giữa chừng rollback hết, thử lại, hết 10 lần thì FAILED", async () => {
    const row = await prepared("Thử lại");
    await act(actor(), classId, row.id, "SCHEDULE", { release: before() });
    await makeDue(row.id);
    const failing = {
      beforeCommit: async () => {
        throw Object.assign(new Error("chữ riêng tư không được lưu"), {
          code: "P2034",
        });
      },
    };
    expect((await tick(failing)).RETRY).toBe(1);
    expect((await seen(row.id)).contentStatus).toBe("WAITING_PROCESSING");
    let release = (await pendingOf(row.id))!;
    expect(release).toMatchObject({ attemptCount: 1, lastErrorCode: "P2034" });
    expect(release.nextAttemptAt.getTime()).toBeGreaterThan(Date.now());
    // Chưa tới giờ thử lại thì không quét.
    expect((await tick()).PUBLISHED).toBe(0);
    const ready = () =>
      owner.lessonPlanRelease.update({
        where: { id: release.id },
        data: { nextAttemptAt: new Date(Date.now() - 1000) },
      });
    for (let i = 2; i <= 9; i++) {
      await ready();
      await tick(failing);
    }
    release = (await pendingOf(row.id))!;
    expect(release.attemptCount).toBe(9);
    await ready();
    expect((await tick(failing)).FAILED).toBe(1);
    expect(await stateOf(row.id)).toMatchObject({
      pending: null,
      visibility: "NEVER",
      issue: { status: "FAILED", reasonCode: "RETRY_EXHAUSTED" },
    });
    expect((await seen(row.id)).contentStatus).toBe("LOCKED");
    // Giáo viên công bố lại được.
    await act(actor(), classId, row.id, "PUBLISH_NOW");
    expect((await stateOf(row.id)).issue).toBeNull();
  });

  it("EX35: một yêu cầu lỗi không chặn yêu cầu khác; worker bắt kịp hơn 50 yêu cầu", async () => {
    const klass = await newClass("wk");
    const rows = [];
    for (let i = 0; i < 55; i++)
      rows.push(await prepared(`Bắt kịp ${i}`, { classId: klass }));
    const idsOf = rows.map((row) => row.id);
    for (const part of [idsOf.slice(0, 50), idsOf.slice(50)])
      await act(actor(), klass, part, "SCHEDULE", {
        release: {
          mode: "FIXED_TIME",
          localDate: "2027-01-01",
          localTime: "08:00",
        },
      });
    for (const id of idsOf) await makeDue(id);
    const broken = idsOf[3]!;
    const result = await tick({
      beforeCommit: async (_tx: unknown, due: { lessonId: string }) => {
        if (due.lessonId === broken) throw new Error("x");
      },
    });
    expect(result).toMatchObject({ PUBLISHED: 54, RETRY: 1 });
  });
});

describe("Kết thúc lớp và khóa workspace", () => {
  it("EX31/EX32/EX69: xem trước đếm lịch chờ, kết thúc lớp hủy lịch, mở lại không hồi sinh", async () => {
    const klass = await newClass("kt");
    const pupil = await m03Student(owner, {
      workspaceId: teacher.workspaceId,
      suffix: `${suffix}kt`,
      name: "kt",
      code: `HVK${suffix}`,
    });
    const enrolled = await m03Membership(owner, {
      workspaceId: teacher.workspaceId,
      classId: klass,
      studentId: pupil.student.id,
      joinedAt: new Date("2026-01-01T00:00:00Z"),
    });
    const past = () => new Date(Date.now() - 9 * DAY - slot++ * 3 * HOUR);
    const open = await prepared("Mở trước kết thúc", {
      classId: klass,
      status: "COMPLETED",
      startsAt: past(),
    });
    const waiting = await prepared("Chờ kết thúc", {
      classId: klass,
      startsAt: past(),
    });
    await act(actor(), klass, open.id, "PUBLISH_NOW");
    await act(actor(), klass, waiting.id, "SCHEDULE", {
      release: { mode: "ON_COMPLETION" },
    });
    const preview = await completionPreview(actor(), klass);
    expect(preview.warnings).toMatchObject({ programReleasesToCancel: 1 });
    // Fixture tạo lớp thẳng trong DB nên bộ đếm của workspace chưa có lớp nào.
    await owner.workspaceUsage.update({
      where: { workspaceId: teacher.workspaceId },
      data: { classCount: { increment: 1 } },
    });
    await completeClass(actor(), klass, {
      expectedVersion: preview.version,
      completionMode: "MATERIALS_AND_RESULTS",
      confirm: true,
    });
    expect(await pendingOf(waiting.id)).toBeNull();
    expect(
      reasonsOf(await rejects(() => act(actor(), klass, open.id, "HIDE"))),
    ).toContain("CLASS_NOT_ACTIVE");
    // EX39: học viên đã kết thúc vẫn đọc bản đã công bố trước lúc kết thúc.
    expect(
      (await getMyProgramLesson(studentOf(pupil), enrolled.id, open.id))
        .contentStatus,
    ).toBe("OPEN");
    const closed = await owner.classroom.findUniqueOrThrow({
      where: { id: klass },
    });
    await reopenClass(actor(), klass, {
      expectedVersion: closed.version,
      membershipIds: [],
      reason: "Học thêm",
    });
    expect(await pendingOf(waiting.id)).toBeNull();
  });

  it("EX33/EX34: khóa rồi mở workspace giữa hai lượt worker vẫn hủy lịch, lưu lý do và lịch sử", async () => {
    const klass = await newClass("kh", other);
    const row = await prepared("Khóa", { classId: klass, who: other });
    await act(actor(other), klass, row.id, "SCHEDULE", { release: before() });
    const version = (await getLessonPlan(actor(other), row.id)).publication
      .version;
    await owner.workspace.update({
      where: { id: other.workspaceId },
      data: { status: "LOCKED" },
    });
    expect(
      codeOf(
        await rejects(() =>
          preparedAction(actor(other), klass, [row.id], "PUBLISH_NOW"),
        ),
      ),
    ).toBe("WORKSPACE_LOCKED");
    await owner.workspace.update({
      where: { id: other.workspaceId },
      data: { status: "ACTIVE" },
    });
    await tick();
    const state = (await getLessonPlan(actor(other), row.id)).publication;
    expect(state).toMatchObject({
      pending: null,
      visibility: "NEVER",
      version: version + 1,
      issue: { status: "CANCELLED", reasonCode: "WORKSPACE_LOCKED" },
    });
    const history = await getLessonPublicationHistory(actor(other), row.id);
    expect(history.items[0]).toMatchObject({
      event: "pending_cancelled",
      system: true,
      reasonCode: "WORKSPACE_LOCKED",
    });
  });
});

describe("Quyền đọc của học viên", () => {
  it("EX38/EX40/EX41: tạm nghỉ vẫn đọc; người ngoài, buổi lớp khác và người đã rời đều 404", async () => {
    const row = await prepared("Chỉ lớp này");
    await act(actor(), classId, row.id, "PUBLISH_NOW");
    await owner.membership.update({
      where: { id: member.id },
      data: { status: "PAUSED" },
    });
    expect((await seen(row.id)).contentStatus).toBe("OPEN");
    await owner.membership.update({
      where: { id: member.id },
      data: { status: "ACTIVE" },
    });
    const outsider = await m03Student(owner, {
      workspaceId: other.workspaceId,
      suffix: `${suffix}ng`,
      name: "ngoai",
      code: `HVO${suffix}`,
    });
    expect(
      codeOf(
        await rejects(() =>
          getMyProgramLesson(studentOf(outsider), member.id, row.id),
        ),
      ),
    ).toBe("MEMBERSHIP_NOT_FOUND");
    const elsewhere = await prepared("Lớp khác", {
      classId: await newClass("lk"),
    });
    for (const id of [
      elsewhere.id,
      "khong-co",
      (await lesson({ status: "DRAFT" })).id,
    ])
      expect(codeOf(await rejects(() => seen(id)))).toBe("LESSON_NOT_FOUND");
    const leaver = await m03Student(owner, {
      workspaceId: teacher.workspaceId,
      suffix: `${suffix}ro`,
      name: "roi",
      code: `HVR${suffix}`,
    });
    const gone = await m03Membership(owner, {
      workspaceId: teacher.workspaceId,
      classId,
      studentId: leaver.student.id,
      joinedAt: new Date("2026-01-01T00:00:00Z"),
    });
    const read = () => getMyProgramLesson(studentOf(leaver), gone.id, row.id);
    expect((await read()).contentStatus).toBe("OPEN");
    await owner.membership.update({
      where: { id: gone.id },
      data: { status: "WITHDRAWN", endedAt: new Date() },
    });
    expect(codeOf(await rejects(read))).toBe("MEMBERSHIP_NOT_FOUND");
  });
});

describe("Tổng quan lớp", () => {
  it("AC11/EX70: bản riêng; chưa công bố vẫn thấy lộ trình; sửa không lộ; ẩn/hiện", async () => {
    await saveClassSyllabus(actor(), classId, {
      overview: "Tổng quan V1",
      expectedVersion: 0,
    });
    let mine = await getMyProgram(student(), member.id);
    expect(mine.overview).toEqual({ visibility: "LOCKED" });
    expect(mine.lessons.length).toBeGreaterThan(0);
    await actSyllabus(actor(), classId, "PUBLISH_NOW");
    await saveClassSyllabus(actor(), classId, {
      overview: "Tổng quan V2",
      expectedVersion: 1,
    });
    mine = await getMyProgram(student(), member.id);
    expect(mine.overview).toMatchObject({ content: "Tổng quan V1" });
    expect(
      (await getClassSyllabus(actor(), classId)).publication,
    ).toMatchObject({ hasUnpublishedChanges: true, revisionNo: 1 });
    await actSyllabus(actor(), classId, "HIDE");
    expect((await getMyProgram(student(), member.id)).overview).toEqual({
      visibility: "LOCKED",
    });
    await actSyllabus(actor(), classId, "SHOW_EXISTING");
    expect((await getMyProgram(student(), member.id)).overview).toMatchObject({
      content: "Tổng quan V1",
    });
    expect(await actSyllabus(actor(), classId, "PUBLISH_NOW")).toMatchObject({
      revisionNo: 2,
    });
    expect(await actSyllabus(actor(), classId, "PUBLISH_NOW")).toMatchObject({
      unchanged: true,
    });
    const history = await getSyllabusPublicationHistory(actor(), classId);
    expect(history.items.map((item) => item.event)).toEqual([
      "published",
      "shown",
      "hidden",
      "published",
    ]);
  });
});

describe("Mặc định, sao chép, lịch sử", () => {
  it("EX51/EX52: đổi mặc định có phiên bản, không đụng lịch đã hẹn", async () => {
    const klass = await newClass("cs");
    expect((await getProgram(actor(), klass)).policy).toEqual({
      defaultMode: "MANUAL",
      defaultOffsetMinutes: null,
      version: 0,
    });
    const row = await prepared("CS", { classId: klass });
    await act(actor(), klass, row.id, "SCHEDULE", { release: before(60) });
    const pending = await pendingOf(row.id);
    const saved = await updateProgramPolicy(actor(), klass, {
      defaultMode: "BEFORE_START",
      defaultOffsetMinutes: 2880,
      expectedVersion: 0,
    });
    expect(saved.version).toBe(1);
    expect(await pendingOf(row.id)).toEqual(pending);
    expect(
      codeOf(
        await rejects(() =>
          updateProgramPolicy(actor(), klass, {
            defaultMode: "MANUAL",
            expectedVersion: 0,
          }),
        ),
      ),
    ).toBe("PROGRAM_POLICY_STALE");
    expect(
      codeOf(
        await rejects(() =>
          updateProgramPolicy(actor(), klass, {
            defaultMode: "MANUAL",
            defaultOffsetMinutes: 60,
            expectedVersion: 1,
          }),
        ),
      ),
    ).toBe("PROGRAM_BATCH_INVALID");
  });

  it("EX46: sao chép vào buổi đã công bố chỉ đổi bản soạn", async () => {
    const source = await prepared("Nguồn");
    const target = await prepared("Đích mở");
    await act(actor(), classId, target.id, "PUBLISH_NOW");
    await copyLessonPlan(actor(), target.id, {
      fromLessonId: source.id,
      expectedVersion: 1,
    });
    expect((await seen(target.id)).content!.content).toBe("Đích mở");
  });

  it("Lịch sử: mới nhất trước, có người làm, không có chữ giáo án; xem được từng bản; phân trang 20", async () => {
    const row = await prepared("Lịch sử 1");
    for (let i = 0; i < 12; i++) {
      await act(actor(), classId, row.id, i ? "SHOW_EXISTING" : "PUBLISH_NOW");
      await act(actor(), classId, row.id, "HIDE");
    }
    const page = await getLessonPublicationHistory(actor(), row.id);
    expect(page.items).toHaveLength(20);
    expect(page.items[0]).toMatchObject({ event: "hidden", system: false });
    expect(page.items[0]!.actorName).toContain("Giáo viên");
    expect(JSON.stringify(page)).not.toContain("Lịch sử 1");
    const rest = await getLessonPublicationHistory(actor(), row.id, {
      cursor: page.nextCursor!,
    });
    expect(rest.items).toHaveLength(4);
    expect(rest.nextCursor).toBeNull();
    const published = rest.items.at(-1)!;
    expect(published).toMatchObject({ event: "published", revisionNo: 1 });
    const detail = await getLessonPublicationHistory(actor(), row.id, {
      revisionId: published.revisionId!,
    });
    expect(detail.revision).toMatchObject({
      revisionNo: 1,
      content: { content: "Lịch sử 1" },
    });
    expect(JSON.stringify(detail)).not.toContain("BÍ MẬT");
  });
});

describe("Realtime", () => {
  it("AC15: nháp và hẹn cập nhật chỉ báo giáo viên; công bố báo cả học viên, một tín hiệu cho cả lô", async () => {
    const payloads: Array<{ u: string; id: string; k: string; c: string }> = [];
    const listener = listenChannels({
      channels: [REALTIME_CHANNEL],
      onNotify: (_channel, payload) => payloads.push(JSON.parse(payload)),
    });
    const settle = () => new Promise((resolve) => setTimeout(resolve, 300));
    const take = async () => {
      await settle();
      const rows = payloads
        .splice(0)
        .filter((row) => row.id === classId && row.k.startsWith("program"))
        .map(
          (row) =>
            `${row.k}:${row.u === person.user.id ? "HV" : row.u === teacher.userId ? "GV" : "khác"}`,
        )
        .sort();
      return rows;
    };
    try {
      const started = Date.now();
      while (!listener.connected()) {
        if (Date.now() - started > 5000) throw new Error("LISTEN timeout");
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      const notifications = await owner.notification.count({
        where: { userId: person.user.id },
      });
      const a = await prepared("SSE a");
      const b = await prepared("SSE b");
      expect(new Set(await take())).toEqual(
        new Set(["program_draft_changed:GV"]),
      );
      await act(actor(), classId, [a.id, b.id], "PUBLISH_NOW");
      expect(await take()).toEqual([
        "program_changed:GV",
        "program_changed:HV",
      ]);
      await save(a.id, "SSE a2");
      await take();
      await act(actor(), classId, a.id, "SCHEDULE", { release: before() });
      expect(await take()).toEqual(["program_changed:GV"]);
      await act(actor(), classId, a.id, "HIDE");
      expect(await take()).toEqual([
        "program_changed:GV",
        "program_changed:HV",
      ]);
      // Lệnh bị từ chối không phát gì; không có dòng thông báo nào.
      await rejects(() => act(actor(), classId, a.id, "CANCEL_PENDING"));
      expect(await take()).toEqual([]);
      expect(
        await owner.notification.count({ where: { userId: person.user.id } }),
      ).toBe(notifications);
    } finally {
      await listener.close();
    }
  });
});

it("gắn bài đúng buổi trong chương trình 200 buổi và giữ quyền xem bài riêng", async () => {
  const classId = await newClass("p200");
  const roster = await m03Membership(owner, {
    workspaceId: teacher.workspaceId,
    classId,
    studentId: person.student.id,
    joinedAt: new Date("2026-01-01T00:00:00Z"),
  });
  const order = [];
  for (let index = 0; index < 200; index++) {
    const row = await lesson({
      classId,
      startsAt: new Date(Date.now() + (index + 800) * DAY),
    });
    const dueAt = new Date(row.endsAt.getTime() + DAY);
    const { assignment } = await m05Assignment(owner, {
      workspaceId: teacher.workspaceId,
      teacherId: teacher.userId,
      classId,
      lessonId: row.id,
      dueAt,
      membershipIds: [roster.id],
      title: "Bài " + index,
    });
    order.push({
      id: row.id,
      assignments: [
        {
          id: assignment.id,
          title: "Bài " + index,
          label: "NOT_SUBMITTED",
          dueAt,
        },
      ],
    });
  }
  const privateAssignment = await m05Assignment(owner, {
    workspaceId: teacher.workspaceId,
    teacherId: teacher.userId,
    classId,
    scope: "INDIVIDUAL",
    membershipIds: [roster.id],
    title: "Bài riêng ngoài buổi",
  });
  await m05Assignment(owner, {
    workspaceId: teacher.workspaceId,
    teacherId: teacher.userId,
    classId,
    lessonId: order[0]!.id,
    scope: "INDIVIDUAL",
    title: "Bài không được giao cho em này",
  });
  const result = await getMyProgram(student(), roster.id);
  expect(result.lessons).toHaveLength(200);
  for (const [index, expected] of order.entries())
    expect(result.lessons[index]).toMatchObject(expected);
  expect(JSON.stringify(result)).not.toContain(privateAssignment.assignment.id);
  expect(JSON.stringify(result)).not.toContain(
    "Bài không được giao cho em này",
  );
  await expect(
    readStudentAssignment(student(), privateAssignment.assignment.id),
  ).resolves.toMatchObject({ title: "Bài riêng ngoài buổi" });
});
