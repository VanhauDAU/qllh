import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@qllh/database";
import {
  cloneClass,
  getLessonPlan,
  getMyProgram,
  getMyProgramLesson,
  getProgram,
  provisionTeacher,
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
import { cleanupM04 } from "../support/m04-fixtures";
import { act } from "../support/program-fixtures";

/*
 * Công bố chương trình ở lớp 200 buổi (thiết kế 10.4), học viên đã hoàn thành
 * khóa (EX39) và nhân bản lớp (EX47). Dữ liệu tạo thẳng bằng SQL cho nhanh.
 */
const suffix = randomUUID().slice(0, 8);
const ids = fixtureIds(suffix);
const DAY = 86_400_000;
const LESSONS = 200;
const FILLER = "Nội dung dài. ".repeat(600).slice(0, 8000);
let teacher: { userId: string; workspaceId: string };
let classId = "";
let studentId = "";
let student: { id: string; email: string; role: "STUDENT"; requestId: string };
const actor = () => ({
  id: teacher.userId,
  role: "TEACHER" as const,
  requestId: ids.requestId,
});
const enrol = (history?: Parameters<typeof m03Membership>[1]["history"]) =>
  m03Membership(owner, {
    workspaceId: teacher.workspaceId,
    classId,
    studentId,
    joinedAt: new Date("2026-01-01T00:00:00Z"),
    history,
  });

async function p95(rounds: number, work: (round: number) => Promise<unknown>) {
  const times: number[] = [];
  for (let round = 0; round < rounds; round += 1) {
    const start = performance.now();
    await work(round);
    times.push(performance.now() - start);
  }
  times.sort((a, b) => a - b);
  return Math.round(times[Math.ceil(rounds * 0.95) - 1]!);
}

beforeAll(async () => {
  teacher = await provisionTeacher(
    {
      id: await fixtureAdmin(suffix),
      role: "ADMIN" as const,
      requestId: ids.requestId,
    },
    {
      name: `Giáo viên scale ${suffix}`,
      email: ids.email("scale"),
      phoneE164: `+849${Date.now().toString().slice(-8)}`,
      workspaceName: `M04 scale ${suffix}`,
      workspaceSlug: `it-scale-${suffix}`,
    },
  );
  const klass = await m03Class(owner, {
    workspaceId: teacher.workspaceId,
    teacherId: teacher.userId,
    tag: `${suffix}s`,
  });
  classId = klass.id;
  const person = await m03Student(owner, {
    workspaceId: teacher.workspaceId,
    suffix: `${suffix}hv`,
    name: "scale",
    code: `HVS${suffix}`,
  });
  studentId = person.student.id;
  student = {
    id: person.user.id,
    email: person.user.email,
    role: "STUDENT",
    requestId: ids.requestId,
  };
});
afterAll(async () => {
  await cleanupM04(owner, [teacher.workspaceId]);
  await cleanupFixtures(suffix);
  await owner.$disconnect();
  await db.$disconnect();
});

describe("Quy mô và phạm vi đọc", () => {
  it("EX39: học viên đã hoàn thành khóa chỉ thấy buổi trước ngày hoàn thành", async () => {
    const base = {
      workspaceId: teacher.workspaceId,
      classId,
      teacherId: teacher.userId,
    };
    const completedAt = new Date(Date.now() - 10 * DAY);
    const [early, late] = [
      await m03Lesson(owner, {
        ...base,
        startsAt: new Date(completedAt.getTime() - 5 * DAY),
      }),
      await m03Lesson(owner, {
        ...base,
        startsAt: new Date(completedAt.getTime() + 5 * DAY),
      }),
    ];
    for (const lesson of [early, late]) {
      await owner.lessonPlan.create({
        data: {
          workspaceId: teacher.workspaceId,
          lessonId: lesson.id,
          content: `Bài của ${lesson.code}`,
          version: 1,
          createdById: teacher.userId,
          updatedById: teacher.userId,
        },
      });
      await act(actor(), classId, lesson.id, "PUBLISH_NOW");
    }
    const member = await enrol([{ toStatus: "COMPLETED", at: completedAt }]);
    // Lớp kết thúc mà không cho xem lại: không đọc được gì.
    await expect(getMyProgram(student, member.id)).rejects.toMatchObject({
      code: "MEMBERSHIP_NOT_FOUND",
    });
    await owner.completionSnapshot.create({
      data: {
        workspaceId: teacher.workspaceId,
        membershipId: member.id,
        completedAt,
        mode: "MATERIALS_AND_RESULTS",
      },
    });
    const program = await getMyProgram(student, member.id);
    expect(program.lessons.map((row) => row.id)).toEqual([early.id]);
    const open = await getMyProgramLesson(student, member.id, early.id);
    expect(JSON.stringify(open)).toContain(`Bài của ${early.code}`);
    await expect(
      getMyProgramLesson(student, member.id, late.id),
    ).rejects.toMatchObject({ code: "LESSON_NOT_FOUND" });
    await owner.completionSnapshot.deleteMany({
      where: { membershipId: member.id },
    });
    await owner.membershipChange.deleteMany({
      where: { membershipId: member.id },
    });
    await owner.membership.delete({ where: { id: member.id } });
  });

  it("EX47: nhân bản lớp không mang theo mặc định, bản công bố hay lịch hẹn", async () => {
    await updateProgramPolicy(actor(), classId, {
      defaultMode: "BEFORE_START",
      defaultOffsetMinutes: 60,
      expectedVersion: 0,
    });
    const { version } = await owner.classroom.findUniqueOrThrow({
      where: { id: classId },
    });
    const clone = await cloneClass(actor(), classId, {
      expectedVersion: version,
    });
    const program = await getProgram(actor(), clone.id);
    expect(program.policy).toMatchObject({ defaultMode: "MANUAL" });
    expect(program.lessons).toEqual([]);
    expect(program.syllabus.visibility).toBe("NEVER");
  });

  it(`lớp ${LESSONS} buổi: danh sách không kèm chữ giáo án, p95 dưới 300 ms`, async () => {
    const start = Date.now() + 30 * DAY;
    const rows = Array.from({ length: LESSONS }, (_, index) => ({
      id: `${suffix}-l${index}`,
      code: `B${300 + index}`,
      startsAt: new Date(start + index * DAY),
    }));
    const sample = await owner.lesson.findFirstOrThrow({ where: { classId } });
    await owner.lesson.createMany({
      data: rows.map((row) => ({
        id: row.id,
        workspaceId: teacher.workspaceId,
        classId,
        code: row.code,
        kind: sample.kind,
        status: "SCHEDULED" as const,
        startsAt: row.startsAt,
        endsAt: new Date(row.startsAt.getTime() + 90 * 60_000),
        timezone: sample.timezone,
        localOrigin: { localDate: "2026-01-01", startLocal: "19:00" },
        mode: sample.mode,
        createdById: sample.createdById,
        publishedAt: new Date(),
      })),
    });
    await owner.lessonPlan.createMany({
      data: rows.map((row) => ({
        workspaceId: teacher.workspaceId,
        lessonId: row.id,
        title: `Bài ${row.code}`,
        content: FILLER,
        version: 1,
        createdById: teacher.userId,
        updatedById: teacher.userId,
      })),
    });
    const batches = [0, 50, 100, 150].map((at) =>
      rows.slice(at, at + 50).map((row) => row.id),
    );
    const batch = await p95(batches.length, (round) =>
      act(actor(), classId, batches[round]!, "PUBLISH_NOW"),
    );
    const member = await enrol();
    const pick = (round: number) => rows[(round * 7) % LESSONS]!.id;
    const result = {
      batch50: batch,
      teacherList: await p95(40, () => getProgram(actor(), classId)),
      teacherLesson: await p95(40, (round) =>
        getLessonPlan(actor(), pick(round)),
      ),
      studentList: await p95(40, () => getMyProgram(student, member.id)),
      studentLesson: await p95(40, (round) =>
        getMyProgramLesson(student, member.id, pick(round)),
      ),
    };
    console.info("program scale p95 (ms)", JSON.stringify(result));
    const [teacherList, studentList] = [
      JSON.stringify(await getProgram(actor(), classId)),
      JSON.stringify(await getMyProgram(student, member.id)),
    ];
    expect(teacherList).not.toContain("Nội dung dài.");
    expect(studentList).not.toContain("Nội dung dài.");
    const { batch50, ...reads } = result;
    // Lô đo cả đọc phiên bản từng buổi và xem trước nên rộng hơn mốc 2 giây
    // của riêng lệnh xác nhận (đã kiểm ở m04-program-publication).
    expect(batch50).toBeLessThan(5000);
    for (const value of Object.values(reads)) expect(value).toBeLessThan(300);
  }, 120_000);
});
