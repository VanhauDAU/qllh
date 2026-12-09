import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@qllh/database";
import {
  activateClass,
  assertSeatAvailable,
  archiveClass,
  archiveCourse,
  changeClassCourse,
  cloneClass,
  completeClass,
  createClass,
  createCourse,
  deleteDraftClass,
  exportClassStudentsCsv,
  getClassDetail,
  listCourses,
  provisionTeacher,
  reconcileClassroomUsage,
  reopenClass,
  restoreClass,
  teacherTransaction,
  withCapacityLock,
} from "@qllh/services";
import {
  cleanupFixtures,
  fixtureAdmin,
  fixtureIds,
  owner,
} from "../support/m01-fixtures";

const suffix = randomUUID().slice(0, 8);
const ids = fixtureIds(suffix);
let teacher: { userId: string; workspaceId: string };
let other: { userId: string; workspaceId: string };
const actor = (person = teacher) => ({
  id: person.userId,
  role: "TEACHER" as const,
  requestId: ids.requestId,
});
const input = (courseId: string, name: string) => ({
  courseId,
  name,
  capacity: 5,
  mode: "ONLINE",
  baseFee: "0",
  timezone: "Asia/Ho_Chi_Minh",
});

async function member(classId: string, index: number) {
  const user = await owner.user.create({
    data: {
      id: randomUUID(),
      name: `Học viên ${index} ${suffix}`,
      email: ids.email(`member-${index}`),
      role: "STUDENT",
      status: "ACTIVE",
      emailVerified: true,
      phoneE164: `+8494${String(Date.now() + index).slice(-7)}`,
    },
  });
  const student = await owner.workspaceStudent.create({
    data: {
      workspaceId: teacher.workspaceId,
      userId: user.id,
      code: `HV${suffix}${index}`,
      joinedAt: new Date(),
    },
  });
  return owner.membership.create({
    data: {
      workspaceId: teacher.workspaceId,
      classId,
      studentId: student.id,
      status: "ACTIVE",
      joinedAt: new Date(),
    },
  });
}

beforeAll(async () => {
  const adminId = await fixtureAdmin(suffix);
  for (const [index, label] of ["owner", "other"].entries()) {
    const person = await provisionTeacher(
      { id: adminId, role: "ADMIN", requestId: ids.requestId },
      {
        name: `Giáo viên ${label} ${suffix}`,
        email: ids.email(label),
        phoneE164: `+849${String(Date.now()).slice(-7)}${index}`,
        workspaceName: `Nghiệm thu ${label} ${suffix}`,
        workspaceSlug: `it-accept-${label}-${suffix}`,
      },
    );
    if (index === 0) teacher = person;
    else other = person;
  }
});
afterAll(async () => {
  await cleanupFixtures(suffix);
  await owner.$disconnect();
  await db.$disconnect();
});

describe("AT-009 khóa học và lớp học", () => {
  it("giới hạn tên khóa theo workspace và tên lớp theo khóa", async () => {
    const name = `Trùng tên ${suffix}`;
    const first = await createCourse(actor(), { name });
    await expect(
      createCourse(actor(), { name: name.toUpperCase() }),
    ).rejects.toMatchObject({
      code: "COURSE_NAME_TAKEN",
    });
    await createCourse(actor(other), { name });
    const second = await createCourse(actor(), { name: `${name} khác` });
    await createClass(actor(), input(first.id, name));
    await expect(
      createClass(actor(), input(first.id, name.toUpperCase())),
    ).rejects.toMatchObject({
      code: "CLASS_NAME_TAKEN",
    });
    await createClass(actor(), input(second.id, name));
    const archivedCourse = await createCourse(actor(), {
      name: `Lưu trữ ${suffix}`,
    });
    await archiveCourse(actor(), archivedCourse.id, {
      expectedVersion: archivedCourse.version,
    });
    expect(
      (await reconcileClassroomUsage(teacher.workspaceId)).courseCount.actual,
    ).toBe((await listCourses(actor(), { status: "ACTIVE" })).items.length);
  });

  it("chặn đổi khóa khi lớp có đơn và xóa lớp khi có membership", async () => {
    const course = await createCourse(actor(), { name: `Đơn ${suffix}` });
    const target = await createCourse(actor(), { name: `Đích ${suffix}` });
    const classroom = await createClass(
      actor(),
      input(course.id, `Lớp đơn ${suffix}`),
    );
    const form = await owner.admissionFormVersion.create({
      data: {
        workspaceId: teacher.workspaceId,
        classId: classroom.id,
        version: 1,
        config: {},
        createdById: teacher.userId,
      },
    });
    await owner.application.create({
      data: {
        workspaceId: teacher.workspaceId,
        classId: classroom.id,
        formVersionId: form.id,
        emailNormalized: ids.email("applicant"),
        name: "Người nộp",
        phoneE164: "+84912345678",
        searchText: `nguoi nop ${suffix}`,
        privacyVersion: "v1",
        termsAcceptedAt: new Date(),
      },
    });
    await expect(
      changeClassCourse(actor(), classroom.id, {
        courseId: target.id,
        expectedVersion: classroom.version,
      }),
    ).rejects.toMatchObject({ code: "CLASS_HAS_BUSINESS_DATA" });
    expect((await getClassDetail(actor(), classroom.id)).courseId).toBe(
      course.id,
    );

    const withMember = await createClass(
      actor(),
      input(course.id, `Lớp có học viên ${suffix}`),
    );
    await member(withMember.id, 1);
    await expect(
      deleteDraftClass(actor(), withMember.id, {
        expectedVersion: withMember.version,
      }),
    ).rejects.toMatchObject({ code: "CLASS_HAS_BUSINESS_DATA" });
    expect(
      await owner.classroom.findUnique({ where: { id: withMember.id } }),
    ).not.toBeNull();
  });

  it("clone không mang dữ liệu, kết thúc đóng nhận học, mở lại đúng người và khôi phục COMPLETED", async () => {
    const course = await createCourse(actor(), { name: `Vòng đời ${suffix}` });
    const classroom = await createClass(
      actor(),
      input(course.id, `Vòng đời ${suffix}`),
    );
    const first = await member(classroom.id, 2);
    const second = await member(classroom.id, 3);
    await owner.classPrivateNote.create({
      data: {
        workspaceId: teacher.workspaceId,
        classId: classroom.id,
        body: "Ghi chú riêng",
        updatedById: teacher.userId,
      },
    });
    const clone = await cloneClass(actor(), classroom.id, {
      expectedVersion: classroom.version,
    });
    expect(clone.status).toBe("DRAFT");
    expect(clone.admissionStatus).toBe("NOT_OPEN");
    expect(clone.imageAssetId).toBeNull();
    expect(clone.meetingUrl).toBeNull();
    expect(await owner.membership.count({ where: { classId: clone.id } })).toBe(
      0,
    );
    expect(
      await owner.classPrivateNote.count({ where: { classId: clone.id } }),
    ).toBe(0);

    const active = await activateClass(actor(), classroom.id, {
      expectedVersion: classroom.version,
    });
    const completed = await completeClass(actor(), classroom.id, {
      expectedVersion: active.version,
      completionMode: "RESULTS_ONLY",
      confirm: true,
    });
    expect((await getClassDetail(actor(), classroom.id)).admissionStatus).toBe(
      "CLOSED",
    );
    await expect(
      teacherTransaction(actor(), { write: true }, ({ tx, workspaceId }) =>
        withCapacityLock(
          tx,
          { workspaceId, classIds: [classroom.id] },
          (lock) =>
            assertSeatAvailable(tx, lock, {
              classId: classroom.id,
              personKey: `e:${ids.email("late")}`,
            }),
        ),
      ),
    ).rejects.toMatchObject({ code: "CLASS_STATE_INVALID" });
    const archived = await archiveClass(actor(), classroom.id, {
      expectedVersion: completed.version,
    });
    const restored = await restoreClass(actor(), classroom.id, {
      expectedVersion: archived.version,
    });
    expect(restored.status).toBe("COMPLETED");
    const reopened = await reopenClass(actor(), classroom.id, {
      expectedVersion: restored.version,
      membershipIds: [first.id],
      reason: "Mở lại một học viên",
    });
    expect(reopened.status).toBe("ACTIVE");
    expect(
      (await owner.membership.findUniqueOrThrow({ where: { id: first.id } }))
        .status,
    ).toBe("ACTIVE");
    expect(
      (await owner.membership.findUniqueOrThrow({ where: { id: second.id } }))
        .status,
    ).toBe("COMPLETED");
    expect((await getClassDetail(actor(), classroom.id)).admissionStatus).toBe(
      "CLOSED",
    );
  });

  it("đối chiếu bộ đếm sai lệch mà không tự sửa và không tính workspace khác", async () => {
    const before = await reconcileClassroomUsage(teacher.workspaceId);
    expect(before.courseCount.stored).toBe(before.courseCount.actual);
    expect(before.classCount.stored).toBe(before.classCount.actual);
    const otherBefore = await reconcileClassroomUsage(other.workspaceId);
    await owner.workspaceUsage.update({
      where: { workspaceId: teacher.workspaceId },
      data: { courseCount: { increment: 2 }, classCount: { increment: 3 } },
    });
    try {
      const result = await reconcileClassroomUsage(teacher.workspaceId);
      expect(result.courseCount).toEqual({
        stored: before.courseCount.stored + 2,
        actual: before.courseCount.actual,
      });
      expect(result.classCount).toEqual({
        stored: before.classCount.stored + 3,
        actual: before.classCount.actual,
      });
      expect(await reconcileClassroomUsage(other.workspaceId)).toEqual(
        otherBefore,
      );
      const stored = await owner.workspaceUsage.findUniqueOrThrow({
        where: { workspaceId: teacher.workspaceId },
      });
      expect(stored.courseCount).toBe(result.courseCount.stored);
      expect(stored.classCount).toBe(result.classCount.stored);
    } finally {
      await owner.workspaceUsage.update({
        where: { workspaceId: teacher.workspaceId },
        data: { courseCount: { decrement: 2 }, classCount: { decrement: 3 } },
      });
    }
  });
});

describe("AT-004 khóa học và lớp học", () => {
  it("giáo viên khác nhận 404 và không thấy payload lớp/khóa", async () => {
    const marker = `bí mật ${suffix}`;
    const course = await createCourse(actor(), {
      name: `Riêng ${suffix}`,
      description: marker,
    });
    const classroom = await createClass(actor(), {
      ...input(course.id, `Riêng ${suffix}`),
      description: marker,
    });
    await expect(
      getClassDetail(actor(other), classroom.id),
    ).rejects.toMatchObject({
      code: "CLASS_NOT_FOUND",
      status: 404,
    });
    expect((await listCourses(actor(other), { q: suffix })).items).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ id: course.id })]),
    );
  });
});

describe("AT-036 dữ liệu lớp", () => {
  it("giữ chuỗi XSS như dữ liệu và chặn công thức trong CSV học viên", async () => {
    const xss = `<img src=x onerror=alert('${suffix}')>`;
    const course = await createCourse(actor(), {
      name: `XSS ${suffix} ${xss}`,
      description: xss,
    });
    const classroom = await createClass(actor(), {
      ...input(course.id, `XSS ${suffix} ${xss}`),
      description: xss,
    });
    expect((await getClassDetail(actor(), classroom.id)).description).toBe(xss);
    const created = await member(classroom.id, 4);
    await owner.membership.update({
      where: { id: created.id },
      data: { alias: `=HYPERLINK("https://example.invalid", "${suffix}")` },
    });
    const csv = await exportClassStudentsCsv(actor(), classroom.id);
    expect(csv).toContain(`"'=HYPERLINK(""https://example.invalid""`);
    expect(csv).not.toContain(`"=HYPERLINK(`);
  });
});
