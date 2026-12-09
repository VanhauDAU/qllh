import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@qllh/database";
import { instantToLocal } from "@qllh/domain";
import {
  changeMembership,
  previewMembershipHistory,
  applyMembershipHistory,
  reviewMembershipRequest,
  getStudent,
  listStudents,
  putStudentNote,
  putStudentTags,
  provisionTeacher,
  submitMembershipRequest,
  listMyMembershipRequests,
} from "@qllh/services";
import {
  cleanupFixtures,
  fixtureAdmin,
  fixtureIds,
  owner,
} from "../support/m01-fixtures";
import { m03Class, m03Membership, m03Student } from "../support/m03-fixtures";

const suffix = randomUUID().slice(0, 8);
const ids = fixtureIds(suffix);
let teacher: { userId: string; workspaceId: string };
let classId = "";
let memberId = "";
let studentId = "";
let user: { id: string; email: string };
const teacherActor = () => ({
  id: teacher.userId,
  role: "TEACHER" as const,
  requestId: ids.requestId,
});
const memberActor = () => ({
  id: user.id,
  email: user.email,
  role: "STUDENT" as const,
  requestId: ids.requestId,
});
const today = () => instantToLocal(new Date(), "Asia/Ho_Chi_Minh").date;
beforeAll(async () => {
  const adminId = await fixtureAdmin(suffix);
  teacher = await provisionTeacher(
    { id: adminId, role: "ADMIN", requestId: ids.requestId },
    {
      name: `Giáo viên ${suffix}`,
      email: ids.email("teacher"),
      phoneE164: `+848${Date.now().toString().slice(-8)}`,
      workspaceName: `M03 students ${suffix}`,
      workspaceSlug: `it-m03-stu-${suffix}`,
    },
  );
  const klass = await m03Class(owner, {
    workspaceId: teacher.workspaceId,
    teacherId: teacher.userId,
    tag: suffix,
    capacity: 1,
  });
  classId = klass.id;
  const created = await m03Student(owner, {
    workspaceId: teacher.workspaceId,
    suffix,
    name: "students",
    code: `HV${suffix}`,
  });
  user = created.user;
  studentId = created.student.id;
  const m = await m03Membership(owner, {
    workspaceId: teacher.workspaceId,
    classId,
    studentId,
    joinedAt: new Date("2026-01-01T00:00:00Z"),
  });
  memberId = m.id;
});
afterAll(async () => {
  await cleanupFixtures(suffix);
  await owner.$disconnect();
  await db.$disconnect();
});
describe("M03 students service", () => {
  it("lists one row per workspace student and keeps private notes out of member requests", async () => {
    const list = await listStudents(teacherActor(), {});
    expect(list.items.filter((s) => s.id === studentId)).toHaveLength(1);
    await putStudentNote(teacherActor(), studentId, null, {
      body: "Ghi chú nội bộ",
      expectedVersion: 0,
    });
    await putStudentTags(teacherActor(), studentId, { labels: ["Cần hỗ trợ"] });
    const detail = await getStudent(teacherActor(), studentId);
    expect(detail.notes[0]?.body).toBe("Ghi chú nội bộ");
    expect(detail.tags.map((t) => t.label)).toContain("Cần hỗ trợ");
    const my = await listMyMembershipRequests(memberActor(), memberId);
    expect(JSON.stringify(my)).not.toContain("Ghi chú nội bộ");
  });
  it("returns CLASS_FULL and keeps PAUSED after a released seat is taken", async () => {
    const paused = await changeMembership(teacherActor(), memberId, "PAUSE", {
      expectedVersion: 0,
      effectiveDate: today(),
      keepSeat: false,
      reason: "Nghỉ thử",
    });
    expect(paused.status).toBe("PAUSED");
    const second = await m03Student(owner, {
      workspaceId: teacher.workspaceId,
      suffix,
      name: "second",
      code: `HVS${suffix}`,
    });
    await m03Membership(owner, {
      workspaceId: teacher.workspaceId,
      classId,
      studentId: second.student.id,
      joinedAt: new Date("2026-01-01T00:00:00Z"),
    });
    await expect(
      changeMembership(teacherActor(), memberId, "RETURN", {
        expectedVersion: 1,
        reason: "Quay lại",
      }),
    ).rejects.toMatchObject({ code: "CLASS_FULL" });
    const current = await owner.membership.findUniqueOrThrow({
      where: { id: memberId },
    });
    expect(current.status).toBe("PAUSED");
  });
  it("lets the member request a return in MEMBER context", async () => {
    const request = await submitMembershipRequest(memberActor(), memberId, {
      kind: "RETURN",
      reason: "Xin quay lại",
    });
    expect(request.status).toBe("PENDING");
    const mine = await listMyMembershipRequests(memberActor(), memberId);
    expect(mine.map((x) => x.id)).toContain(request.id);
  });
  it("rejects an unfillable return request without changing membership", async () => {
    const pending = await listMyMembershipRequests(memberActor(), memberId);
    const request = pending.find((r) => r.status === "PENDING");
    expect(request).toBeDefined();
    await expect(
      reviewMembershipRequest(teacherActor(), request!.id, "APPROVE", {
        expectedVersion: request!.version,
        reviewReason: "Đồng ý",
        keepSeat: false,
      }),
    ).rejects.toMatchObject({ code: "CLASS_FULL" });
    const rejected = await reviewMembershipRequest(
      teacherActor(),
      request!.id,
      "REJECT",
      { expectedVersion: request!.version, reviewReason: "Lớp đã đầy" },
    );
    expect(rejected.status).toBe("REJECTED");
  });
  it("previews and applies a historical correction once", async () => {
    const membership = await owner.membership.findUniqueOrThrow({
      where: { id: memberId },
      include: { changes: true },
    });
    const pause = membership.changes.find(
      (c) => c.toStatus === "PAUSED" && !c.voidedAt,
    )!;
    const input = {
      changeId: pause.id,
      toStatus: "PAUSED" as const,
      effectiveDate: today(),
      keepSeat: false,
    };
    const preview = await previewMembershipHistory(
      teacherActor(),
      memberId,
      input,
    );
    expect(preview.occupiedDelta).toBe(0);
    const applied = await applyMembershipHistory(teacherActor(), memberId, {
      ...input,
      expectedVersion: membership.version,
      reason: "Sửa ngày hiệu lực",
    });
    expect(applied.correctionId).toBeTruthy();
    expect(
      (
        await owner.membershipChange.findUniqueOrThrow({
          where: { id: pause.id },
        })
      ).voidedAt,
    ).not.toBeNull();
    await expect(
      applyMembershipHistory(teacherActor(), memberId, {
        ...input,
        expectedVersion: membership.version,
        reason: "Lặp lại",
      }),
    ).rejects.toBeDefined();
  });
});
