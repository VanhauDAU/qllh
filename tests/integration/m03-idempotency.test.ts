import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@qllh/database";
import { instantToLocal, type RecurrenceRule } from "@qllh/domain";
import {
  createAbsenceOnBehalf,
  createLesson,
  createSchedule,
  previewSchedule,
  provisionTeacher,
  submitAbsences,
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

/*
 * Idempotency-Key của lệnh tạo M03 (thiết kế M03 mục 11, race 15.2 mục 10):
 * mất phản hồi sau commit → gửi lại cùng key không tạo buổi/báo vắng thứ hai;
 * hai lời gọi đồng thời cùng key chỉ ghi một lần; cùng key khác payload bị từ
 * chối; không có key thì hành vi như cũ.
 */
const suffix = randomUUID().slice(0, 8);
const ids = fixtureIds(suffix);
const DAY = 86_400_000;
let seq = 0;
const tag = () => `${suffix.slice(0, 4)}${String(seq++).padStart(3, "0")}`;
const key = () => `it-${randomUUID()}`;
const localIn = (days: number) =>
  instantToLocal(new Date(Date.now() + days * DAY), "Asia/Ho_Chi_Minh").date;

let teacher: { userId: string; workspaceId: string };
let student: { id: string; email: string };
let memberId = "";
let classId = "";
const teacherActor = () => ({
  id: teacher.userId,
  role: "TEACHER" as const,
  requestId: ids.requestId,
});
const studentActor = () => ({
  id: student.id,
  email: student.email,
  role: "STUDENT" as const,
  requestId: ids.requestId,
});

async function newClass() {
  const klass = await m03Class(owner, {
    workspaceId: teacher.workspaceId,
    teacherId: teacher.userId,
    tag: tag(),
  });
  return klass.id;
}

const lessonCount = (id: string) =>
  owner.lesson.count({
    where: { workspaceId: teacher.workspaceId, classId: id },
  });

async function futureLesson(days: number) {
  const lesson = await m03Lesson(owner, {
    workspaceId: teacher.workspaceId,
    classId,
    teacherId: teacher.userId,
    startsAt: new Date(Date.now() + days * DAY),
  });
  return lesson.id;
}

const absenceCount = (lessonId: string) =>
  owner.absenceRequest.count({
    where: { workspaceId: teacher.workspaceId, lessonId },
  });

beforeAll(async () => {
  const adminId = await fixtureAdmin(suffix);
  teacher = await provisionTeacher(
    { id: adminId, role: "ADMIN", requestId: ids.requestId },
    {
      name: `Giáo viên ${suffix}`,
      email: ids.email("teacher"),
      phoneE164: `+846${Date.now().toString().slice(-8)}`,
      workspaceName: `M03 idempotency ${suffix}`,
      workspaceSlug: `it-m03-idem-${suffix}`,
    },
  );
  classId = await newClass();
  const person = await m03Student(owner, {
    workspaceId: teacher.workspaceId,
    suffix,
    name: "idempotency",
    code: `HV${suffix}`,
  });
  student = person.user;
  const member = await m03Membership(owner, {
    workspaceId: teacher.workspaceId,
    classId,
    studentId: person.student.id,
    joinedAt: new Date("2026-01-01T00:00:00Z"),
  });
  memberId = member.id;
});

afterAll(async () => {
  // IdempotencyRecord không có FK tới User: dọn theo actor của test.
  if (teacher && student)
    await owner.idempotencyRecord.deleteMany({
      where: { actorId: { in: [teacher.userId, student.id] } },
    });
  await cleanupFixtures(suffix);
  await owner.$disconnect();
  await db.$disconnect();
});

describe("M03 Idempotency-Key", () => {
  const lessonInput = (startLocal = "08:00") => ({
    kind: "EXTRA" as const,
    localDate: localIn(30),
    startLocal,
    durationMin: 60,
  });

  it("buổi lẻ: gửi lại cùng key trả cùng kết quả, chỉ một buổi", async () => {
    const id = await newClass();
    const idempotencyKey = key();
    const first = await createLesson(teacherActor(), id, lessonInput(), {
      idempotencyKey,
    });
    const again = await createLesson(teacherActor(), id, lessonInput(), {
      idempotencyKey,
    });
    expect(again).toEqual(first);
    expect(await lessonCount(id)).toBe(1);
    const record = await owner.idempotencyRecord.findUniqueOrThrow({
      where: {
        actorId_operation_key: {
          actorId: teacher.userId,
          operation: "m03.lesson.create",
          key: idempotencyKey,
        },
      },
    });
    expect(record.result).toMatchObject({ id: first.id, code: first.code });
    expect(record.expiresAt.getTime()).toBeGreaterThan(
      Date.now() + 23 * 3_600_000,
    );
  });

  it("buổi lẻ: cùng key khác payload → IDEMPOTENCY_CONFLICT, không ghi thêm", async () => {
    const id = await newClass();
    const idempotencyKey = key();
    await createLesson(teacherActor(), id, lessonInput(), { idempotencyKey });
    await expect(
      createLesson(teacherActor(), id, lessonInput("10:00"), {
        idempotencyKey,
      }),
    ).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT", status: 409 });
    // Cùng key nhưng lớp khác cũng là payload khác.
    await expect(
      createLesson(teacherActor(), classId, lessonInput(), { idempotencyKey }),
    ).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
    expect(await lessonCount(id)).toBe(1);
  });

  it("buổi lẻ: hai lời gọi đồng thời cùng key chỉ tạo một buổi", async () => {
    const id = await newClass();
    const idempotencyKey = key();
    const results = await Promise.all([
      createLesson(teacherActor(), id, lessonInput(), { idempotencyKey }),
      createLesson(teacherActor(), id, lessonInput(), { idempotencyKey }),
    ]);
    expect(results[0].id).toBe(results[1].id);
    expect(await lessonCount(id)).toBe(1);
  });

  it("buổi lẻ: không có key → hai lần gọi tạo hai buổi như cũ", async () => {
    const id = await newClass();
    const first = await createLesson(teacherActor(), id, lessonInput());
    const second = await createLesson(teacherActor(), id, lessonInput());
    expect(first.id).not.toBe(second.id);
    expect(first.startsAt).toBeInstanceOf(Date);
    expect(await lessonCount(id)).toBe(2);
  });

  it("key sai định dạng → lỗi validation, không ghi gì", async () => {
    const id = await newClass();
    for (const bad of ["short", "có dấu cách và ký tự lạ", "x".repeat(192)])
      await expect(
        createLesson(teacherActor(), id, lessonInput(), {
          idempotencyKey: bad,
        }),
      ).rejects.toMatchObject({ name: "ZodError" });
    expect(await lessonCount(id)).toBe(0);
  });

  it("key hết hạn được dùng lại như key mới", async () => {
    const id = await newClass();
    const idempotencyKey = key();
    await createLesson(teacherActor(), id, lessonInput(), { idempotencyKey });
    await owner.idempotencyRecord.updateMany({
      where: { actorId: teacher.userId, key: idempotencyKey },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await createLesson(teacherActor(), id, lessonInput("10:00"), {
      idempotencyKey,
    });
    expect(await lessonCount(id)).toBe(2);
  });

  it("lịch lặp: gửi lại cùng key không tạo thêm buổi", async () => {
    const id = await newClass();
    const start = new Date(Date.now() + 14 * DAY);
    const rule: RecurrenceRule = {
      schemaVersion: 1,
      intervalWeeks: 1,
      slots: [
        {
          weekday: instantToLocal(start, "Asia/Ho_Chi_Minh").weekday,
          startLocal: "18:00",
          durationMin: 90,
        },
      ],
      end: { count: 3 },
      skipHolidays: false,
      exclusions: [],
      dstChoices: {},
    };
    const input = { localStartDate: localIn(14), rule };
    const preview = await previewSchedule(teacherActor(), id, input);
    const body = { ...input, previewHash: preview.hash };
    const idempotencyKey = key();
    const first = await createSchedule(teacherActor(), id, body, {
      idempotencyKey,
    });
    const again = await createSchedule(teacherActor(), id, body, {
      idempotencyKey,
    });
    expect(again).toEqual(first);
    expect(await lessonCount(id)).toBe(3);
    expect(
      await owner.recurrence.count({
        where: { workspaceId: teacher.workspaceId, classId: id },
      }),
    ).toBe(1);
  });

  it("học viên báo vắng: gửi lại và gửi đồng thời cùng key chỉ một yêu cầu", async () => {
    const lessonId = await futureLesson(5);
    const body = {
      membershipId: memberId,
      lessonIds: [lessonId],
      reason: "Ốm",
    };
    const idempotencyKey = key();
    const results = await Promise.all([
      submitAbsences(studentActor(), body, { idempotencyKey }),
      submitAbsences(studentActor(), body, { idempotencyKey }),
    ]);
    expect(results[1]).toEqual(results[0]);
    const again = await submitAbsences(studentActor(), body, {
      idempotencyKey,
    });
    expect(again).toEqual(results[0]);
    expect(await absenceCount(lessonId)).toBe(1);

    await expect(
      submitAbsences(
        studentActor(),
        { ...body, reason: "Bận việc" },
        { idempotencyKey },
      ),
    ).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
    // Không key: lệnh chạy lại thật và bị chặn bởi quy tắc nghiệp vụ như cũ.
    await expect(submitAbsences(studentActor(), body)).rejects.toMatchObject({
      code: "ABSENCE_EXISTS",
    });
    expect(await absenceCount(lessonId)).toBe(1);
  });

  it("giáo viên ghi thay: gửi lại cùng key chỉ một yêu cầu", async () => {
    const lessonId = await futureLesson(6);
    const body = { membershipId: memberId, reason: "Phụ huynh báo" };
    const idempotencyKey = key();
    const first = await createAbsenceOnBehalf(teacherActor(), lessonId, body, {
      idempotencyKey,
    });
    const again = await createAbsenceOnBehalf(teacherActor(), lessonId, body, {
      idempotencyKey,
    });
    expect(again).toEqual(first);
    expect(await absenceCount(lessonId)).toBe(1);
    // Cùng key cho buổi khác là payload khác.
    const other = await futureLesson(8);
    await expect(
      createAbsenceOnBehalf(teacherActor(), other, body, { idempotencyKey }),
    ).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
    expect(await absenceCount(other)).toBe(0);
    // Không key, buổi đã có báo vắng hiện hành: lỗi nghiệp vụ, không phải 500.
    await expect(
      createAbsenceOnBehalf(teacherActor(), lessonId, body),
    ).rejects.toMatchObject({ code: "ABSENCE_EXISTS" });
    expect(await absenceCount(lessonId)).toBe(1);
  });
});
