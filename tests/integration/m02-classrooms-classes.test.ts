import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@qllh/database";
import {
  activateClass,
  assertSeatAvailable,
  archiveClass,
  changeClassCapacity,
  classStudents,
  cloneClass,
  completeClass,
  completionPreview,
  createClass,
  createCourse,
  deleteCourse,
  deleteDraftClass,
  getClassDetail,
  exportClassStudentsCsv,
  listClasses,
  nextCode,
  provisionTeacher,
  reopenClass,
  restoreClass,
  teacherTransaction,
  updateClass,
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
let courseId: string;
const actor = () => ({
  id: teacher.userId,
  role: "TEACHER" as const,
  requestId: ids.requestId,
});
const classInput = (name: string) => ({
  courseId,
  name,
  capacity: 10,
  mode: "ONLINE",
  baseFee: "100000",
  timezone: "Asia/Ho_Chi_Minh",
});

beforeAll(async () => {
  const adminId = await fixtureAdmin(suffix);
  teacher = await provisionTeacher(
    { id: adminId, role: "ADMIN", requestId: ids.requestId },
    {
      name: `Giáo viên ${suffix}`,
      email: ids.email("class"),
      phoneE164: `+849${String(Date.now()).slice(-8)}`,
      workspaceName: `Lớp ${suffix}`,
      workspaceSlug: `it-class-${suffix}`,
    },
  );
  other = await provisionTeacher(
    { id: adminId, role: "ADMIN", requestId: ids.requestId },
    {
      name: `Giáo viên khác ${suffix}`,
      email: ids.email("other-class"),
      phoneE164: `+849${String(Date.now() + 1).slice(-8)}`,
      workspaceName: `Lớp khác ${suffix}`,
      workspaceSlug: `it-other-class-${suffix}`,
    },
  );
  courseId = (await createCourse(actor(), { name: `Khóa ${suffix}` })).id;
});
afterAll(async () => {
  await cleanupFixtures(suffix);
  await owner.$disconnect();
  await db.$disconnect();
});

describe("M02 classrooms classes", () => {
  it("issues sequential class codes under concurrent creation", async () => {
    const rows = await Promise.all(
      Array.from({ length: 4 }, (_, i) =>
        createClass(actor(), classInput(`Lớp ${suffix} ${i}`)),
      ),
    );
    expect(rows.map((row) => row.code).sort()).toEqual([
      "L001",
      "L002",
      "L003",
      "L004",
    ]);
    const page = await listClasses(actor(), { q: suffix });
    expect(page.items).toHaveLength(4);
    expect(JSON.stringify(page)).not.toContain("meetingUrlCipher");
    const foreignActor = {
      id: other.userId,
      role: "TEACHER" as const,
      requestId: ids.requestId,
    };
    expect((await listClasses(foreignActor, { q: suffix })).items).toHaveLength(
      0,
    );
    await expect(
      getClassDetail(foreignActor, rows[0]!.id),
    ).rejects.toMatchObject({ code: "CLASS_NOT_FOUND" });
  });
  it("keeps course history after deleting its draft class", async () => {
    const course = await createCourse(actor(), { name: `Lịch sử ${suffix}` });
    const draft = await createClass(actor(), {
      ...classInput(`Nháp ${suffix}`),
      courseId: course.id,
    });
    await deleteDraftClass(actor(), draft.id, {
      expectedVersion: draft.version,
    });
    await expect(
      deleteCourse(actor(), course.id, { expectedVersion: course.version }),
    ).rejects.toMatchObject({ code: "COURSE_HAS_CLASSES" });
  });

  it("activates, changes capacity and clones without copying link", async () => {
    const created = await createClass(actor(), {
      ...classInput(`Riêng ${suffix}`),
      meetingUrl: "https://example.com/meeting",
      plannedWeekdays: [1, 3, 5],
      plannedStartTime: "18:30",
      plannedEndTime: "20:00",
      plannedSessions: 24,
    });
    const detail = await getClassDetail(actor(), created.id);
    expect(detail.meetingUrl).toBe("https://example.com/meeting");
    const active = await activateClass(actor(), created.id, {
      expectedVersion: created.version,
    });
    expect(active.status).toBe("ACTIVE");
    const resized = await changeClassCapacity(actor(), created.id, {
      capacity: 2,
      expectedVersion: active.version,
    });
    expect(resized.capacity).toBe(2);
    const clone = await cloneClass(actor(), created.id, {
      expectedVersion: resized.version,
    });
    expect(clone.status).toBe("DRAFT");
    expect(clone.meetingUrl).toBeNull();
    expect(clone.imageAssetId).toBeNull();
    // Lịch dự kiến được nhân bản cùng lớp.
    expect(clone).toMatchObject({
      plannedWeekdays: [1, 3, 5],
      plannedStartTime: "18:30",
      plannedEndTime: "20:00",
      plannedSessions: 24,
    });
    const secondClone = await cloneClass(actor(), created.id, {
      expectedVersion: resized.version,
    });
    expect(secondClone.name).not.toBe(clone.name);
    const preview = await completionPreview(actor(), created.id);
    expect(preview.effects).toContain("m02.membership-snapshot");
    const completed = await completeClass(actor(), created.id, {
      completionMode: "RESULTS_ONLY",
      confirm: true,
      expectedVersion: resized.version,
    });
    expect(completed.status).toBe("COMPLETED");
    const archived = await archiveClass(actor(), created.id, {
      expectedVersion: completed.version,
    });
    expect(archived.status).toBe("ARCHIVED");
    const restored = await restoreClass(actor(), created.id, {
      expectedVersion: archived.version,
    });
    expect(restored.status).toBe("COMPLETED");
    const reopened = await reopenClass(actor(), created.id, {
      expectedVersion: restored.version,
      membershipIds: [],
      reason: "Kiểm tra mở lại",
    });
    expect(reopened.status).toBe("ACTIVE");
  });

  it("stores the fee policy and copies it when cloning (Q15)", async () => {
    const policy = {
      unit: "SESSION",
      timing: "PREPAID",
      cycle: "EVERY_N_SESSIONS",
      cycleSessions: 8,
      packages: [{ sessions: 10, discountPercent: 5, name: " Gói 10 " }],
      absence: "UNEXCUSED_CHARGED",
    };
    const created = await createClass(actor(), {
      ...classInput(`Học phí gói ${suffix}`),
      baseFee: "200000",
      feePolicy: policy,
    });
    expect(created).toMatchObject({
      feeUnit: "SESSION",
      feePolicy: {
        unit: "SESSION",
        timing: "PREPAID",
        cycleSessions: 8,
        packages: [{ sessions: 10, discountPercent: 5, name: "Gói 10" }],
        renewAtRemaining: 2,
        absence: "UNEXCUSED_CHARGED",
        dueDays: null,
      },
    });
    // Lớp không gửi chính sách là trọn khóa, trả góp mỗi tháng.
    const legacy = await createClass(actor(), classInput(`Trọn ${suffix}`));
    expect(legacy).toMatchObject({
      feeUnit: "COURSE",
      feePolicy: { unit: "COURSE", installment: { mode: "MONTHLY" } },
    });
    // Đóng trước mà không có gói → lỗi kiểm tra.
    await expect(
      createClass(actor(), {
        ...classInput(`Gói thiếu ${suffix}`),
        feePolicy: { unit: "SESSION", timing: "PREPAID", packages: [] },
      }),
    ).rejects.toThrow();

    const monthly = await updateClass(actor(), created.id, {
      ...classInput(`Học phí gói ${suffix}`),
      baseFee: "900000",
      feePolicy: { unit: "MONTH", timing: "POSTPAID", period: "CALENDAR" },
      plannedWeekdays: [1, 3],
      plannedStartTime: "18:30",
      plannedEndTime: "20:00",
      plannedDayTimes: { "3": "19:00" },
      expectedVersion: created.version,
    });
    expect(monthly).toMatchObject({
      baseFee: 900000n,
      feeUnit: "MONTH",
      feePolicy: { unit: "MONTH", period: "CALENDAR", dueDays: null },
      plannedDayTimes: { "3": "19:00" },
    });
    const clone = await cloneClass(actor(), created.id, {
      expectedVersion: monthly.version,
    });
    expect(clone).toMatchObject({
      feeUnit: "MONTH",
      feePolicy: { unit: "MONTH", period: "CALENDAR" },
      plannedDayTimes: { "3": "19:00" },
    });

    // CHECK của database: hình thức trong chính sách phải khớp cột feeUnit.
    await expect(
      owner.classroom.update({
        where: { id: created.id },
        data: { feeUnit: "WEEK" },
      }),
    ).rejects.toThrow();
  });

  it("never reduces capacity below a concurrent hold", async () => {
    const created = await createClass(actor(), {
      ...classInput(`Tranh chỗ ${suffix}`),
      capacity: 2,
    });
    const active = await activateClass(actor(), created.id, {
      expectedVersion: created.version,
    });
    async function hold(email: string) {
      return teacherTransaction(
        actor(),
        { write: true },
        ({ tx, workspaceId }) =>
          withCapacityLock(
            tx,
            { workspaceId, classIds: [created.id] },
            async (lock) => {
              await assertSeatAvailable(tx, lock, {
                classId: created.id,
                personKey: `e:${email}`,
              });
              const expiresAt = new Date(lock.now.getTime() + 3_600_000);
              const invitation = await tx.invitation.create({
                data: {
                  workspaceId,
                  classId: created.id,
                  code: await nextCode(tx, workspaceId, "LM"),
                  source: "DIRECT",
                  emailNormalized: email,
                  feeSnapshot: 0n,
                  issuedAt: lock.now,
                  expiresAt,
                  issuedById: teacher.userId,
                },
              });
              await tx.seatHold.create({
                data: {
                  workspaceId,
                  classId: created.id,
                  invitationId: invitation.id,
                  personKey: `e:${email}`,
                  emailNormalized: email,
                  expiresAt,
                },
              });
            },
          ),
      );
    }
    await hold(`first-${suffix}@example.com`);
    const results = await Promise.allSettled([
      hold(`second-${suffix}@example.com`),
      changeClassCapacity(actor(), created.id, {
        capacity: 1,
        expectedVersion: active.version,
      }),
    ]);
    expect(
      results.filter((result) => result.status === "rejected"),
    ).toHaveLength(1);
    const row = await owner.classroom.findUniqueOrThrow({
      where: { id: created.id },
    });
    const held = await owner.seatHold.count({
      where: { classId: created.id, status: "HELD" },
    });
    expect(row.capacity).toBeGreaterThanOrEqual(held);
  });

  it("paginates nullable expected start without repeating classes", async () => {
    await createClass(actor(), {
      ...classInput(`Có ngày ${suffix}`),
      expectedStart: "2027-01-15",
    });
    for (const order of ["asc", "desc"] as const) {
      const seen = new Set<string>();
      let cursor: string | null = null;
      for (let i = 0; i < 30; i++) {
        const page = await listClasses(actor(), {
          q: suffix,
          sort: "expectedStart",
          order,
          limit: 1,
          ...(cursor ? { cursor } : {}),
        });
        if (!page.items.length) break;
        expect(seen.has(page.items[0]!.id)).toBe(false);
        seen.add(page.items[0]!.id);
        cursor = page.nextCursor;
        if (!cursor) break;
      }
      expect(seen.size).toBe(
        (await listClasses(actor(), { q: suffix, limit: 100 })).items.length,
      );
    }
  });

  it("records a completion snapshot for each active membership", async () => {
    const created = await createClass(
      actor(),
      classInput(`Kết thúc ${suffix}`),
    );
    const active = await activateClass(actor(), created.id, {
      expectedVersion: created.version,
    });
    const user = await owner.user.create({
      data: {
        id: randomUUID(),
        name: `Học viên ${suffix}`,
        email: ids.email("student-class"),
        role: "STUDENT",
        status: "ACTIVE",
        emailVerified: true,
        phoneE164: `+8493${String(Date.now()).slice(-7)}`,
      },
    });
    const student = await owner.workspaceStudent.create({
      data: {
        workspaceId: teacher.workspaceId,
        userId: user.id,
        code: `HV${suffix}`,
        joinedAt: new Date(),
      },
    });
    const member = await owner.membership.create({
      data: {
        workspaceId: teacher.workspaceId,
        classId: created.id,
        studentId: student.id,
        status: "ACTIVE",
        joinedAt: new Date(),
      },
    });
    const listed = await classStudents(actor(), created.id);
    expect(listed.find((row) => row.id === member.id)?.name).toBe(
      `Học viên ${suffix}`,
    );
    // Tab Học viên của lớp mở được trang chi tiết học viên.
    expect(listed.find((row) => row.id === member.id)?.studentId).toBe(
      student.id,
    );
    const csv = await exportClassStudentsCsv(actor(), created.id);
    expect(csv).toContain(`HV${suffix}`);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(
      await owner.outboxEvent.count({
        where: {
          type: "m02.class.students_exported",
          dedupeKey: `m02.class.students_exported:${created.id}:${ids.requestId}`,
        },
      }),
    ).toBe(1);
    const completed = await completeClass(actor(), created.id, {
      expectedVersion: active.version,
      completionMode: "MATERIALS_AND_RESULTS",
      confirm: true,
    });
    expect(completed.status).toBe("COMPLETED");
    expect(
      (await owner.membership.findUniqueOrThrow({ where: { id: member.id } }))
        .status,
    ).toBe("COMPLETED");
    const snapshots = await owner.completionSnapshot.findMany({
      where: { membershipId: member.id },
    });
    expect(snapshots).toHaveLength(1);
    expect(snapshots[0]?.mode).toBe("MATERIALS_AND_RESULTS");
    const reopened = await reopenClass(actor(), created.id, {
      expectedVersion: completed.version,
      membershipIds: [member.id],
      reason: "Tiếp tục học",
    });
    expect(reopened.status).toBe("ACTIVE");
    expect(
      (await owner.membership.findUniqueOrThrow({ where: { id: member.id } }))
        .status,
    ).toBe("ACTIVE");
  });
});
