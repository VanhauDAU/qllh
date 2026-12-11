import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@qllh/database";
import {
  attendanceMatrix,
  correctAttendance,
  listAttendanceRevisions,
  provisionTeacher,
  saveAttendanceDraft,
  saveLessonAttendance,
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

// Bảng điểm danh nhập trực tiếp (ADR 0013, Q03/Q11): dữ liệu ma trận mở rộng
// và sửa một ô đã lưu vẫn giữ đúng quy tắc M03.
const suffix = randomUUID().slice(0, 8);
const ids = fixtureIds(suffix);
let teacher: { userId: string; workspaceId: string };
let classId = "";
const members: { id: string }[] = [];
let firstStudent: { id: string; email: string };
let openLesson = "";
let oldLesson = "";
let futureLesson = "";
const actor = () => ({
  id: teacher.userId,
  role: "TEACHER" as const,
  requestId: ids.requestId,
});
const codeOf = (error: unknown) => (error as { code?: string }).code;

beforeAll(async () => {
  const adminId = await fixtureAdmin(suffix);
  teacher = await provisionTeacher(
    { id: adminId, role: "ADMIN", requestId: ids.requestId },
    {
      name: `Giáo viên ${suffix}`,
      email: ids.email("teacher"),
      phoneE164: `+849${Date.now().toString().slice(-8)}`,
      workspaceName: `M03 grid ${suffix}`,
      workspaceSlug: `it-m03-grid-${suffix}`,
    },
  );
  classId = (
    await m03Class(owner, {
      workspaceId: teacher.workspaceId,
      teacherId: teacher.userId,
      tag: suffix,
    })
  ).id;
  for (const name of ["an", "binh"]) {
    const person = await m03Student(owner, {
      workspaceId: teacher.workspaceId,
      suffix: `${suffix}${name}`,
      name,
      code: `HV${name}${suffix}`,
    });
    if (!firstStudent) firstStudent = person.user;
    members.push(
      await m03Membership(owner, {
        workspaceId: teacher.workspaceId,
        classId,
        studentId: person.student.id,
        joinedAt: new Date("2026-01-01T00:00:00Z"),
      }),
    );
  }
  const make = (offsetMs: number) =>
    m03Lesson(owner, {
      workspaceId: teacher.workspaceId,
      classId,
      teacherId: teacher.userId,
      startsAt: new Date(Date.now() + offsetMs),
    });
  oldLesson = (await make(-12 * 86_400_000)).id;
  openLesson = (await make(-3_600_000)).id;
  futureLesson = (await make(5 * 86_400_000)).id;
});
afterAll(async () => {
  await cleanupFixtures(suffix);
  await owner.$disconnect();
  await db.$disconnect();
});

describe("M03 bảng điểm danh nhập trực tiếp", () => {
  it("ma trận trả nháp, trạng thái buổi và đơn báo vắng chờ duyệt", async () => {
    await saveAttendanceDraft(actor(), openLesson, {
      basedOnVersion: 0,
      expectedDraftVersion: 0,
      entries: [{ membershipId: members[0]!.id, status: "LATE" }],
    });
    await submitAbsences(
      { ...firstStudent, role: "STUDENT", requestId: ids.requestId },
      {
        membershipId: members[0]!.id,
        lessonIds: [futureLesson],
        reason: "Đi khám",
      },
    );
    const matrix = await attendanceMatrix(actor(), classId);
    const byId = new Map(matrix.lessons.map((l) => [l.id, l]));
    expect(byId.get(openLesson)?.state).toBe("open");
    expect(byId.get(futureLesson)?.state).toBe("upcoming");
    expect(byId.get(futureLesson)?.pendingAbsences).toBe(1);
    const draft = byId.get(openLesson)?.draft;
    expect(draft?.basedOnVersion).toBe(0);
    expect(draft?.version).toBe(1);
    expect(
      (draft?.payload as Record<string, { status: string }>)[members[0]!.id]
        ?.status,
    ).toBe("LATE");
    const futureIndex = matrix.lessons.findIndex((l) => l.id === futureLesson);
    expect(matrix.rows[0]?.cells[futureIndex]?.absence?.status).toBe("PENDING");
    // Nháp không phải kết quả: ô vẫn trống, chưa có Attendance.
    const openIndex = matrix.lessons.findIndex((l) => l.id === openLesson);
    expect(matrix.rows[0]?.cells[openIndex]?.status).toBeNull();
  });

  describe("hai thiết bị cùng điểm danh (AUD3-01)", () => {
    let lessonId: string;
    const pair: typeof members = [];
    const draftOf = () =>
      owner.attendanceDraft.findUnique({ where: { lessonId } });
    const mark = (index: number, status: string) => ({
      membershipId: pair[index]!.id,
      status,
    });
    const everyone = (status: string) =>
      pair.map((m) => ({ membershipId: m.id, status }));
    // Lớp riêng: không làm lệch chuỗi có mặt của các test khác trong tệp.
    beforeAll(async () => {
      const own = await m03Class(owner, {
        workspaceId: teacher.workspaceId,
        teacherId: teacher.userId,
        tag: `${suffix}2`,
      });
      for (const name of ["chi", "dung"]) {
        const person = await m03Student(owner, {
          workspaceId: teacher.workspaceId,
          suffix: `${suffix}${name}`,
          name,
          code: `HV${name}${suffix}`,
        });
        pair.push(
          await m03Membership(owner, {
            workspaceId: teacher.workspaceId,
            classId: own.id,
            studentId: person.student.id,
            joinedAt: new Date("2026-01-01T00:00:00Z"),
          }),
        );
      }
      lessonId = (
        await m03Lesson(owner, {
          workspaceId: teacher.workspaceId,
          classId: own.id,
          teacherId: teacher.userId,
          startsAt: new Date(Date.now() - 30 * 3_600_000),
        })
      ).id;
    });

    it("lượt lưu nháp dựa trên bản cũ bị từ chối kèm bản hiện tại", async () => {
      const first = await saveAttendanceDraft(actor(), lessonId, {
        basedOnVersion: 0,
        expectedDraftVersion: 0,
        entries: [mark(0, "LATE")],
      });
      expect(first.version).toBe(1);
      // Thiết bị B mở trang trước khi A lưu: vẫn nghĩ chưa có nháp.
      await expect(
        saveAttendanceDraft(actor(), lessonId, {
          basedOnVersion: 0,
          expectedDraftVersion: 0,
          entries: [mark(1, "UNEXCUSED_ABSENCE")],
        }),
      ).rejects.toMatchObject({
        code: "ATTENDANCE_DRAFT_STALE",
        status: 409,
        details: {
          version: 1,
          payload: { [pair[0]!.id]: { status: "LATE" } },
        },
      });
      const row = await draftOf();
      expect(row?.version).toBe(1);
      expect(Object.keys(row!.payload as object)).toEqual([pair[0]!.id]);
    });

    it("hai lượt lưu đồng thời: đúng một lượt thắng, không mất âm thầm", async () => {
      const results = await Promise.allSettled([
        saveAttendanceDraft(actor(), lessonId, {
          basedOnVersion: 0,
          expectedDraftVersion: 1,
          entries: [mark(0, "PRESENT")],
        }),
        saveAttendanceDraft(actor(), lessonId, {
          basedOnVersion: 0,
          expectedDraftVersion: 1,
          entries: [mark(0, "UNEXCUSED_ABSENCE")],
        }),
      ]);
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      const lost = results.find((r) => r.status === "rejected");
      expect((lost as PromiseRejectedResult).reason).toMatchObject({
        code: "ATTENDANCE_DRAFT_STALE",
      });
      expect((await draftOf())?.version).toBe(2);
    });

    it("lưu chính thức không nuốt nháp mới hơn của thiết bị khác", async () => {
      await expect(
        saveLessonAttendance(actor(), lessonId, {
          expectedAttendanceVersion: 0,
          expectedDraftVersion: 1,
          entries: everyone("PRESENT"),
        }),
      ).rejects.toMatchObject({ code: "ATTENDANCE_DRAFT_STALE" });
      expect((await draftOf())?.version).toBe(2);
      await saveLessonAttendance(actor(), lessonId, {
        expectedAttendanceVersion: 0,
        expectedDraftVersion: 2,
        entries: everyone("PRESENT"),
      });
      expect(await draftOf()).toBeNull();
    });

    it("lượt tự lưu tới muộn không dựng lại nháp sau khi đã lưu chính thức", async () => {
      await expect(
        saveAttendanceDraft(actor(), lessonId, {
          basedOnVersion: 0,
          expectedDraftVersion: 0,
          entries: [mark(0, "LATE")],
        }),
      ).rejects.toMatchObject({ code: "ATTENDANCE_STALE" });
      expect(await draftOf()).toBeNull();
    });
  });

  it("lưu thiếu roster vẫn bị từ chối (M03)", async () => {
    await expect(
      saveLessonAttendance(actor(), openLesson, {
        expectedAttendanceVersion: 0,
        entries: [{ membershipId: members[0]!.id, status: "PRESENT" }],
      }),
    ).rejects.toMatchObject({ code: "ROSTER_MISMATCH" });
  });

  it("sửa một ô đã lưu: bắt buộc lý do, chống ghi đè, tăng phiên bản", async () => {
    await saveLessonAttendance(actor(), openLesson, {
      expectedAttendanceVersion: 0,
      entries: members.map((m) => ({ membershipId: m.id, status: "PRESENT" })),
    });
    let matrix = await attendanceMatrix(actor(), classId);
    const index = matrix.lessons.findIndex((l) => l.id === openLesson);
    expect(matrix.lessons[index]?.attendanceVersion).toBe(1);
    expect(matrix.lessons[index]?.draft).toBeNull();
    const cell = matrix.rows[1]!.cells[index]!;
    expect(cell.attendanceId).toBeTruthy();
    expect(cell.historical).toBe(false);

    await expect(
      correctAttendance(actor(), cell.attendanceId!, {
        status: "UNEXCUSED_ABSENCE",
        reason: "",
      }),
    ).rejects.toBeTruthy();
    await expect(
      correctAttendance(actor(), cell.attendanceId!, {
        status: "UNEXCUSED_ABSENCE",
        reason: "Điểm danh nhầm",
        expectedAttendanceVersion: 0,
      }),
    ).rejects.toMatchObject({ code: "ATTENDANCE_STALE" });
    const result = await correctAttendance(actor(), cell.attendanceId!, {
      status: "UNEXCUSED_ABSENCE",
      reason: "Điểm danh nhầm",
      expectedAttendanceVersion: 1,
    });
    expect(result.kind).toBe("CORRECTED");
    matrix = await attendanceMatrix(actor(), classId);
    expect(matrix.lessons[index]?.attendanceVersion).toBe(2);
    expect(matrix.rows[1]?.cells[index]?.status).toBe("UNEXCUSED_ABSENCE");
    expect(
      await owner.attendanceRevision.count({
        where: { attendanceId: cell.attendanceId!, kind: "CORRECTED" },
      }),
    ).toBe(1);
  });

  it("quá hạn sửa thường: phải xác nhận sửa lịch sử", async () => {
    await saveLessonAttendance(actor(), oldLesson, {
      expectedAttendanceVersion: 0,
      entries: members.map((m) => ({ membershipId: m.id, status: "PRESENT" })),
    });
    // Giả lập kết quả đã lưu từ 10 ngày trước (quá attendance.edit_window_days).
    const roster = await owner.attendanceRoster.findMany({
      where: { lessonId: oldLesson },
      include: { attendance: true },
    });
    const old = new Date(Date.now() - 10 * 86_400_000);
    await owner.$transaction([
      owner.$executeRaw`SET LOCAL session_replication_role = replica`,
      owner.attendance.updateMany({
        where: { id: { in: roster.map((r) => r.attendance!.id) } },
        data: { recordedAt: old, firstRecordedAt: old },
      }),
    ]);
    const matrix = await attendanceMatrix(actor(), classId);
    const index = matrix.lessons.findIndex((l) => l.id === oldLesson);
    const cell = matrix.rows[0]!.cells[index]!;
    expect(cell.historical).toBe(true);
    const error = await correctAttendance(actor(), cell.attendanceId!, {
      status: "LATE",
      reason: "Học viên báo lại",
    }).catch((e: unknown) => e);
    expect(codeOf(error)).toBe("CORRECTION_REASON_REQUIRED");
    expect((error as { details?: { historical?: boolean } }).details).toEqual({
      historical: true,
    });
    const done = await correctAttendance(actor(), cell.attendanceId!, {
      status: "LATE",
      lateMinutes: 15,
      reason: "Học viên báo lại",
      historicalAdjustment: true,
    });
    expect(done.kind).toBe("HISTORY_ADJUSTED");
  });

  it("chuỗi có mặt tính từ buổi gần nhất đã điểm danh", async () => {
    const matrix = await attendanceMatrix(actor(), classId);
    // Học viên 1: buổi cũ LATE, buổi gần nhất PRESENT → chuỗi 2.
    expect(matrix.rows[0]?.streak).toBe(2);
    // Học viên 2: buổi gần nhất vắng không phép → chuỗi 0.
    expect(matrix.rows[1]?.streak).toBe(0);
  });

  it("lịch sử sửa một ô: mới nhất trước, có lý do và trạng thái trước/sau", async () => {
    const matrix = await attendanceMatrix(actor(), classId);
    const index = matrix.lessons.findIndex((l) => l.id === openLesson);
    const cell = matrix.rows[1]!.cells[index]!;
    const history = await listAttendanceRevisions(actor(), cell.attendanceId!);
    expect(history.map((item) => item.kind)).toEqual(["CORRECTED", "CREATED"]);
    expect(history[0]).toMatchObject({
      reason: "Điểm danh nhầm",
      byMe: true,
      before: { status: "PRESENT" },
      after: { status: "UNEXCUSED_ABSENCE" },
    });
    expect(history[1]).toMatchObject({ reason: null, before: null });
    await expect(
      listAttendanceRevisions(actor(), "khong-ton-tai"),
    ).rejects.toMatchObject({ code: "ATTENDANCE_NOT_OPEN" });
  });

  it("lớp đã kết thúc: lưu buổi cần lý do; lớp lưu trữ không nhận nháp", async () => {
    const late = (
      await m03Lesson(owner, {
        workspaceId: teacher.workspaceId,
        classId,
        teacherId: teacher.userId,
        startsAt: new Date(Date.now() - 2 * 86_400_000),
      })
    ).id;
    await owner.classroom.update({
      where: { id: classId },
      data: { status: "COMPLETED", completedAt: new Date() },
    });
    const entries = members.map((m) => ({
      membershipId: m.id,
      status: "PRESENT",
    }));
    await expect(
      saveLessonAttendance(actor(), late, {
        expectedAttendanceVersion: 0,
        entries,
      }),
    ).rejects.toMatchObject({ code: "CORRECTION_REASON_REQUIRED" });
    await saveLessonAttendance(actor(), late, {
      expectedAttendanceVersion: 0,
      entries,
      reason: "Giáo viên ghi điểm danh sau khi lớp kết thúc",
    });
    await owner.classroom.update({
      where: { id: classId },
      data: { status: "ARCHIVED" },
    });
    await expect(
      saveAttendanceDraft(actor(), openLesson, {
        basedOnVersion: 0,
        expectedDraftVersion: 0,
        entries: [{ membershipId: members[0]!.id, status: "LATE" }],
      }),
    ).rejects.toMatchObject({ code: "ATTENDANCE_NOT_OPEN" });
  });
});
