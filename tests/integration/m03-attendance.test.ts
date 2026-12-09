import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@qllh/database";
import {
  cancelLesson,
  getLessonAttendance,
  saveLessonAttendance,
  submitAbsences,
  listMyAbsences,
  attendanceMatrix,
  provisionTeacher,
} from "@qllh/services";
import {
  cleanupFixtures,
  fixtureAdmin,
  fixtureIds,
  owner,
} from "../support/m01-fixtures";
import {
  m03Class,
  m03Membership,
  m03Student,
  m03Lesson,
} from "../support/m03-fixtures";

const suffix = randomUUID().slice(0, 8);
const ids = fixtureIds(suffix);
let teacher: { userId: string; workspaceId: string };
let member: { id: string };
let student: { id: string; email: string };
let classId = "";
let pastLesson = "";
let futureLesson = "";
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
const entry = () => ({ membershipId: member.id, status: "PRESENT" as const });
beforeAll(async () => {
  const adminId = await fixtureAdmin(suffix);
  teacher = await provisionTeacher(
    { id: adminId, role: "ADMIN", requestId: ids.requestId },
    {
      name: `Giáo viên ${suffix}`,
      email: ids.email("teacher"),
      phoneE164: `+848${Date.now().toString().slice(-8)}`,
      workspaceName: `M03 attendance ${suffix}`,
      workspaceSlug: `it-m03-att-${suffix}`,
    },
  );
  const klass = await m03Class(owner, {
    workspaceId: teacher.workspaceId,
    teacherId: teacher.userId,
    tag: suffix,
  });
  classId = klass.id;
  const person = await m03Student(owner, {
    workspaceId: teacher.workspaceId,
    suffix,
    name: "attendance",
    code: `HV${suffix}`,
  });
  student = person.user;
  member = await m03Membership(owner, {
    workspaceId: teacher.workspaceId,
    classId,
    studentId: person.student.id,
    joinedAt: new Date("2026-01-01T00:00:00Z"),
  });
  const past = await m03Lesson(owner, {
    workspaceId: teacher.workspaceId,
    classId,
    teacherId: teacher.userId,
    startsAt: new Date(Date.now() - 3_600_000),
  });
  pastLesson = past.id;
  const future = await m03Lesson(owner, {
    workspaceId: teacher.workspaceId,
    classId,
    teacherId: teacher.userId,
    startsAt: new Date(Date.now() + 7 * 86_400_000),
  });
  futureLesson = future.id;
});
afterAll(async () => {
  await cleanupFixtures(suffix);
  await owner.$disconnect();
  await db.$disconnect();
});
describe("M03 điểm danh, báo vắng và race", () => {
  it("mở màn và lưu nháp không tạo Attendance; hai save cùng version chỉ một thành công", async () => {
    const before = await getLessonAttendance(teacherActor(), pastLesson);
    expect(before.roster).toHaveLength(1);
    expect(
      await owner.attendance.count({
        where: { workspaceId: teacher.workspaceId },
      }),
    ).toBe(0);
    const results = await Promise.allSettled([
      saveLessonAttendance(teacherActor(), pastLesson, {
        expectedAttendanceVersion: 0,
        entries: [entry()],
      }),
      saveLessonAttendance(teacherActor(), pastLesson, {
        expectedAttendanceVersion: 0,
        entries: [entry()],
      }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(
      results.find(
        (r) =>
          r.status === "rejected" &&
          (r.reason as { code?: string }).code === "ATTENDANCE_STALE",
      ),
    ).toBeDefined();
    expect(
      await owner.attendance.count({
        where: { workspaceId: teacher.workspaceId },
      }),
    ).toBe(1);
    const matrix = await attendanceMatrix(teacherActor(), classId);
    expect(matrix.rows[0]?.rate).toBe(100);
  });
  it("hai báo vắng đồng thời chỉ tạo một yêu cầu hiện hành", async () => {
    const results = await Promise.allSettled([
      submitAbsences(studentActor(), {
        membershipId: member.id,
        lessonIds: [futureLesson],
        reason: "Bận việc gia đình",
      }),
      submitAbsences(studentActor(), {
        membershipId: member.id,
        lessonIds: [futureLesson],
        reason: "Bận việc gia đình",
      }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(
      (await listMyAbsences(studentActor(), member.id)).filter(
        (r) => r.status === "PENDING",
      ),
    ).toHaveLength(1);
  });
  it("hủy đồng thời với lưu: kết quả đã lưu được giữ nhưng bị loại thống kê, hoặc lưu bị từ chối", async () => {
    const second = await m03Lesson(owner, {
      workspaceId: teacher.workspaceId,
      classId,
      teacherId: teacher.userId,
      startsAt: new Date(Date.now() - 10_800_000),
    });
    const results = await Promise.allSettled([
      saveLessonAttendance(teacherActor(), second.id, {
        expectedAttendanceVersion: 0,
        entries: [entry()],
      }),
      cancelLesson(teacherActor(), second.id, {
        expectedVersion: 0,
        reason: "Hủy thử nghiệm",
      }),
    ]);
    const cancelled = await owner.lesson.findUniqueOrThrow({
      where: { id: second.id },
    });
    expect(cancelled.status).toBe("CANCELLED");
    const saved = await owner.attendance.count({
      where: { roster: { lessonId: second.id } },
    });
    expect(saved === 0 || saved === 1).toBe(true);
    const matrix = await attendanceMatrix(teacherActor(), classId);
    expect(
      matrix.rows[0]?.cells.find((c) => c.lessonId === second.id)?.status,
    ).toBeNull();
    expect(results.some((r) => r.status === "fulfilled")).toBe(true);
  });
});
