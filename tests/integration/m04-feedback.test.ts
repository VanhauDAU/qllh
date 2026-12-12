import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@qllh/database";
import {
  cancelLesson,
  getLessonFeedbackBoard,
  getMyLessonFeedback,
  listFeedbackInbox,
  provisionTeacher,
  saveFeedbackDraft,
  saveLessonAttendance,
  sendFeedback,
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
 * Nhận xét theo buổi (ADR 0013): tự lưu có phiên bản, chỉ buổi đã diễn ra và
 * học viên trong roster, gửi cần đã lưu điểm danh, học viên chỉ thấy bản đã
 * gửi của mình, sửa sau gửi chỉ lộ ra khi gửi lại, buổi hủy thì ẩn, RLS.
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
const people: Person[] = [];
const members: { id: string }[] = [];
let outsider: { id: string } = { id: "" };
let lessonSlot = 0;

const actor = (who = teacher) => ({
  id: who.userId,
  role: "TEACHER" as const,
  requestId: ids.requestId,
});
const studentActor = (person: Person) => ({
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

/** Buổi đã bắt đầu (mặc định) hoặc sắp tới; mỗi buổi một khung giờ riêng. */
function lesson(offsetMs = -2 * DAY) {
  return m03Lesson(owner, {
    workspaceId: teacher.workspaceId,
    classId,
    teacherId: teacher.userId,
    startsAt: new Date(Date.now() + offsetMs - lessonSlot++ * 3 * HOUR),
  });
}

const content = {
  rating: "GREAT",
  tags: ["active", "clear_pronunciation"],
  customTags: ["Chăm chỉ"],
  message: "Phát âm tiến bộ rõ, cố gắng nói to hơn nhé.",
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
    email: ids.email("fb"),
    phoneE164: `+849${Date.now().toString().slice(-8)}`,
    workspaceName: `M04 feedback ${suffix}`,
    workspaceSlug: `it-m04-fb-${suffix}`,
  });
  other = await provisionTeacher(admin, {
    name: `Giáo viên khác ${suffix}`,
    email: ids.email("fb-other"),
    phoneE164: `+848${Date.now().toString().slice(-8)}`,
    workspaceName: `M04 feedback other ${suffix}`,
    workspaceSlug: `it-m04-fb-o-${suffix}`,
  });
  const make = () =>
    m03Class(owner, {
      workspaceId: teacher.workspaceId,
      teacherId: teacher.userId,
      tag: `${suffix}${lessonSlot++}`,
    });
  classId = (await make()).id;
  otherClassId = (await make()).id;
  for (const name of ["an", "binh"]) {
    const person = await m03Student(owner, {
      workspaceId: teacher.workspaceId,
      suffix: `${suffix}${name}`,
      name,
      code: `HV${name}${suffix}`,
    });
    people.push(person);
    members.push(
      await m03Membership(owner, {
        workspaceId: teacher.workspaceId,
        classId,
        studentId: person.student.id,
        joinedAt: new Date("2026-01-01T00:00:00Z"),
      }),
    );
  }
  outsider = await m03Membership(owner, {
    workspaceId: teacher.workspaceId,
    classId: otherClassId,
    studentId: people[0]!.student.id,
    joinedAt: new Date("2026-01-01T00:00:00Z"),
  });
});
afterAll(async () => {
  await owner.workspace.updateMany({
    where: { id: teacher.workspaceId },
    data: { status: "ACTIVE" },
  });
  await cleanupM04(owner, [teacher.workspaceId, other.workspaceId]);
  await cleanupFixtures(suffix);
  await owner.$disconnect();
  await db.$disconnect();
});

describe("M04 nhận xét theo buổi — nháp", () => {
  it("tự lưu có phiên bản; lệch phiên bản → FEEDBACK_STALE", async () => {
    const row = await lesson();
    const first = await saveFeedbackDraft(actor(), row.id, members[0]!.id, {
      ...content,
      expectedVersion: 0,
    });
    expect(first).toMatchObject({ version: 1, state: "READY" });
    const second = await saveFeedbackDraft(actor(), row.id, members[0]!.id, {
      ...content,
      message: "Sửa lời nhắn",
      expectedVersion: 1,
    });
    expect(second.version).toBe(2);
    const stale = await rejects(() =>
      saveFeedbackDraft(actor(), row.id, members[0]!.id, {
        ...content,
        expectedVersion: 1,
      }),
    );
    expect(codeOf(stale)).toBe("FEEDBACK_STALE");
  });

  it("thẻ phải thuộc mức; buổi chưa diễn ra hoặc học viên ngoài lớp bị chặn", async () => {
    const row = await lesson();
    expect(
      codeOf(
        await rejects(() =>
          saveFeedbackDraft(actor(), row.id, members[1]!.id, {
            rating: "OK",
            tags: ["active"],
            expectedVersion: 0,
          }),
        ),
      ),
    ).toBe("FEEDBACK_INVALID");
    const future = await lesson(5 * DAY);
    expect(
      codeOf(
        await rejects(() =>
          saveFeedbackDraft(actor(), future.id, members[0]!.id, {
            ...content,
            expectedVersion: 0,
          }),
        ),
      ),
    ).toBe("FEEDBACK_LESSON_NOT_OPEN");
    expect(
      codeOf(
        await rejects(() =>
          saveFeedbackDraft(actor(), row.id, outsider.id, {
            ...content,
            expectedVersion: 0,
          }),
        ),
      ),
    ).toBe("FEEDBACK_NOT_ELIGIBLE");
  });

  it("giáo viên workspace khác không đọc/ghi được; workspace khóa chỉ đọc", async () => {
    const row = await lesson();
    expect(
      codeOf(await rejects(() => getLessonFeedbackBoard(actor(other), row.id))),
    ).toBe("LESSON_NOT_FOUND");
    await owner.workspace.update({
      where: { id: teacher.workspaceId },
      data: { status: "LOCKED" },
    });
    try {
      expect(
        codeOf(
          await rejects(() =>
            saveFeedbackDraft(actor(), row.id, members[0]!.id, {
              ...content,
              expectedVersion: 0,
            }),
          ),
        ),
      ).toBe("WORKSPACE_LOCKED");
      const board = await getLessonFeedbackBoard(actor(), row.id);
      expect(board.students).toHaveLength(2);
    } finally {
      await owner.workspace.update({
        where: { id: teacher.workspaceId },
        data: { status: "ACTIVE" },
      });
    }
  });
});

/** Các mục gửi đúng phiên bản đang hiện trên màn giáo viên. */
async function shown(lessonId: string, ids = members.map((m) => m.id)) {
  const board = await getLessonFeedbackBoard(actor(), lessonId);
  return {
    items: board.students
      .filter((s) => ids.includes(s.membershipId) && s.feedback.rating)
      .map((s) => ({
        membershipId: s.membershipId,
        expectedVersion: s.feedback.version,
      })),
  };
}

describe("M04 nhận xét theo buổi — gửi", () => {
  it("D13: một bản đổi sau khi xác nhận thì dừng cả lô, không gửi nội dung chưa xem", async () => {
    const row = await lesson();
    await saveLessonAttendance(actor(), row.id, {
      expectedAttendanceVersion: 0,
      entries: members.map((m) => ({ membershipId: m.id, status: "PRESENT" })),
    });
    for (const member of members)
      await saveFeedbackDraft(actor(), row.id, member.id, {
        ...content,
        expectedVersion: 0,
      });
    const confirmed = await shown(row.id);
    expect(confirmed.items).toHaveLength(2);
    await saveFeedbackDraft(actor(), row.id, members[1]!.id, {
      ...content,
      message: "Sửa ở máy khác",
      expectedVersion: 1,
    });
    await expect(
      sendFeedback(actor(), row.id, confirmed),
    ).rejects.toMatchObject({
      code: "FEEDBACK_PREVIEW_CHANGED",
      status: 409,
      details: { membershipIds: [members[1]!.id] },
    });
    expect(
      await owner.lessonFeedback.count({
        where: { lessonId: row.id, sentAt: { not: null } },
      }),
    ).toBe(0);
    expect(await sendFeedback(actor(), row.id, await shown(row.id))).toEqual({
      sent: 2,
      updated: 0,
    });
    // Mất phản hồi rồi gửi lại đúng lệnh cũ: không gửi lần hai.
    expect(
      codeOf(await rejects(() => sendFeedback(actor(), row.id, confirmed))),
    ).toBe("FEEDBACK_PREVIEW_CHANGED");
    expect(
      await owner.lessonFeedback.count({
        where: { lessonId: row.id, sendCount: 1 },
      }),
    ).toBe(2);
  });

  it("D13: học viên không còn trong danh sách buổi cũng phải xem lại", async () => {
    const row = await lesson();
    await saveLessonAttendance(actor(), row.id, {
      expectedAttendanceVersion: 0,
      entries: members.map((m) => ({ membershipId: m.id, status: "PRESENT" })),
    });
    await saveFeedbackDraft(actor(), row.id, members[0]!.id, {
      ...content,
      expectedVersion: 0,
    });
    const confirmed = await shown(row.id);
    await owner.attendanceRoster.updateMany({
      where: { lessonId: row.id, membershipId: members[0]!.id },
      data: { eligible: false, ineligibleReason: "PAUSED_AT_START" },
    });
    expect(
      codeOf(await rejects(() => sendFeedback(actor(), row.id, confirmed))),
    ).toBe("FEEDBACK_PREVIEW_CHANGED");
  });

  it("cần lưu điểm danh trước; học viên chỉ thấy bản đã gửi của mình; sửa chỉ lộ ra khi gửi lại", async () => {
    const row = await lesson();
    await saveFeedbackDraft(actor(), row.id, members[0]!.id, {
      ...content,
      expectedVersion: 0,
    });
    expect(
      codeOf(
        await rejects(async () =>
          sendFeedback(actor(), row.id, await shown(row.id)),
        ),
      ),
    ).toBe("FEEDBACK_ATTENDANCE_REQUIRED");

    await saveLessonAttendance(actor(), row.id, {
      expectedAttendanceVersion: 0,
      entries: members.map((m) => ({ membershipId: m.id, status: "PRESENT" })),
    });
    // Bản chưa có mức không gửi được khi chọn cụ thể.
    await saveFeedbackDraft(actor(), row.id, members[1]!.id, {
      rating: null,
      message: "Chưa xong",
      expectedVersion: 0,
    });
    expect(
      codeOf(
        await rejects(() =>
          sendFeedback(actor(), row.id, {
            items: [{ membershipId: members[1]!.id, expectedVersion: 1 }],
          }),
        ),
      ),
    ).toBe("FEEDBACK_EMPTY");

    expect(await sendFeedback(actor(), row.id, await shown(row.id))).toEqual({
      sent: 1,
      updated: 0,
    });
    const events = await owner.outboxEvent.findMany({
      where: {
        type: "m04.feedback.sent",
        payload: { path: ["lessonId"], equals: row.id },
      },
    });
    expect(events).toHaveLength(1);

    const mine = await getMyLessonFeedback(
      studentActor(people[0]!),
      members[0]!.id,
    );
    expect(mine.items.map((item) => item.lessonId)).toContain(row.id);
    expect(mine.items.find((item) => item.lessonId === row.id)).toMatchObject({
      rating: "GREAT",
      message: content.message,
      sendCount: 1,
    });
    // Học viên khác không xem được nhận xét của bạn.
    expect(
      (await getMyLessonFeedback(studentActor(people[1]!), members[0]!.id))
        .items,
    ).toEqual([]);
    // Bản chưa gửi của học viên 2 không lộ ra.
    expect(
      (
        await getMyLessonFeedback(studentActor(people[1]!), members[1]!.id)
      ).items.find((item) => item.lessonId === row.id),
    ).toBeUndefined();

    const board = await getLessonFeedbackBoard(actor(), row.id);
    const first = board.students.find(
      (s) => s.membershipId === members[0]!.id,
    )!;
    expect(first.feedback.state).toBe("SENT");
    await saveFeedbackDraft(actor(), row.id, members[0]!.id, {
      ...content,
      rating: "EXCELLENT",
      tags: ["outstanding"],
      expectedVersion: first.feedback.version,
    });
    expect(
      (
        await getMyLessonFeedback(studentActor(people[0]!), members[0]!.id)
      ).items.find((item) => item.lessonId === row.id)?.rating,
    ).toBe("GREAT");
    expect(await sendFeedback(actor(), row.id, await shown(row.id))).toEqual({
      sent: 0,
      updated: 1,
    });
    expect(
      (
        await getMyLessonFeedback(studentActor(people[0]!), members[0]!.id)
      ).items.find((item) => item.lessonId === row.id),
    ).toMatchObject({ rating: "EXCELLENT", sendCount: 2 });
    // Gửi lại khi không có gì mới: không tạo sự kiện.
    expect(await sendFeedback(actor(), row.id, await shown(row.id))).toEqual({
      sent: 0,
      updated: 0,
    });
  });

  it("buổi bị hủy: nhận xét đã gửi bị ẩn với học viên", async () => {
    const row = await lesson(-HOUR);
    await owner.lessonFeedback.create({
      data: {
        workspaceId: teacher.workspaceId,
        lessonId: row.id,
        membershipId: members[1]!.id,
        createdById: teacher.userId,
        rating: "OK",
        sentRating: "OK",
        sentAt: new Date(),
        sentById: teacher.userId,
        sendCount: 1,
      },
    });
    const before = await getMyLessonFeedback(
      studentActor(people[1]!),
      members[1]!.id,
    );
    expect(before.items.map((item) => item.lessonId)).toContain(row.id);
    await cancelLesson(actor(), row.id, {
      expectedVersion: row.version,
      reason: "Giáo viên ốm",
    });
    const hidden = await owner.lessonFeedback.findFirstOrThrow({
      where: { lessonId: row.id },
    });
    expect(hidden.hiddenAt).not.toBeNull();
    const after = await getMyLessonFeedback(
      studentActor(people[1]!),
      members[1]!.id,
    );
    expect(after.items.map((item) => item.lessonId)).not.toContain(row.id);
  });

  it("Cần nhận xét: buổi đã lưu điểm danh còn học viên có mặt chưa có nhận xét", async () => {
    const row = await lesson(-3 * DAY);
    await saveLessonAttendance(actor(), row.id, {
      expectedAttendanceVersion: 0,
      entries: [
        { membershipId: members[0]!.id, status: "PRESENT" },
        { membershipId: members[1]!.id, status: "UNEXCUSED_ABSENCE" },
      ],
    });
    const inbox = await listFeedbackInbox(actor());
    // Học viên vắng không bắt buộc có nhận xét.
    expect(inbox.items.find((item) => item.lessonId === row.id)?.missing).toBe(
      1,
    );
    await saveFeedbackDraft(actor(), row.id, members[0]!.id, {
      ...content,
      expectedVersion: 0,
    });
    await sendFeedback(actor(), row.id, await shown(row.id, [members[0]!.id]));
    expect(
      (await listFeedbackInbox(actor())).items.map((item) => item.lessonId),
    ).not.toContain(row.id);
  });
});
