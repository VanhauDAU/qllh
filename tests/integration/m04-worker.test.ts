import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  emitShareStarts,
  M04_EVENTS,
  m04EmailsForOutbox,
  m04NotificationsForOutbox,
  provisionTeacher,
  readNotifications,
  runM04ShareStarts,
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
import { m04Asset, m04Document, m04Share } from "../support/m04-fixtures";

/*
 * Worker M04 (M04-07, thiết kế 12.6, 14): thông báo đọc lại trạng thái lúc
 * gửi, chỉ học viên còn đọc được nhận, chia sẻ hẹn bắt đầu chỉ báo khi tới giờ
 * (lượt mỗi phút), nhận xét buổi học báo đúng học viên được nhận xét (ADR 0013).
 */
const suffix = randomUUID().slice(0, 8);
const ids = fixtureIds(suffix);
let seq = 0;
const tag = () => `${suffix.slice(0, 4)}${String(seq++).padStart(3, "0")}`;
const MIN = 60_000;
const DAY = 86_400_000;
/** Giờ buổi riêng cho mỗi buổi tạo trong test (giáo viên không được trùng lịch). */
let lessonSlot = 0;
const pastLessonStart = () =>
  new Date(Date.now() - 2 * DAY - lessonSlot++ * 3 * 60 * MIN);

let teacher: { userId: string; workspaceId: string };
const teacherActor = () => ({
  id: teacher.userId,
  role: "TEACHER" as const,
  requestId: ids.requestId,
});
type Person = Awaited<ReturnType<typeof m03Student>>;
const studentActor = (person: Person) => ({
  id: person.user.id,
  email: person.user.email,
  role: "STUDENT" as const,
  requestId: ids.requestId,
});

beforeAll(async () => {
  const adminId = await fixtureAdmin(suffix);
  teacher = await provisionTeacher(
    { id: adminId, role: "ADMIN", requestId: ids.requestId },
    {
      name: `Giáo viên ${suffix}`,
      email: ids.email("worker"),
      phoneE164: `+849${String(Date.now()).slice(-6)}02`,
      workspaceName: `M04 worker ${suffix}`,
      workspaceSlug: `it-m04-worker-${suffix}`,
    },
  );
  // Email cảnh báo quota chỉ gửi tài khoản đã kích hoạt.
  await owner.user.update({
    where: { id: teacher.userId },
    data: { status: "ACTIVE", emailVerified: true },
  });
});
afterAll(async () => {
  await owner.workspace.update({
    where: { id: teacher.workspaceId },
    data: { status: "ACTIVE" },
  });
  await cleanupFixtures(suffix);
  await owner.$disconnect();
});

/** Sự kiện outbox thật (để dọn theo workspace), chưa phát. */
async function outbox(type: string, payload: Record<string, unknown>) {
  return owner.outboxEvent.create({
    data: {
      type,
      dedupeKey: `${type}:it:${randomUUID()}`,
      payload: { workspaceId: teacher.workspaceId, ...payload },
    },
  });
}

async function notesOf(eventId: string) {
  return owner.notification.findMany({
    where: { outboxEventId: eventId },
    orderBy: { userId: "asc" },
  });
}

/** Lớp có một học viên đang học, một tạm nghỉ, một đã thôi học. */
async function classWithStudents() {
  const klass = await m03Class(owner, {
    workspaceId: teacher.workspaceId,
    teacherId: teacher.userId,
    tag: tag(),
  });
  const people = [] as Person[];
  for (const name of ["act", "pause", "gone"])
    people.push(
      await m03Student(owner, {
        workspaceId: teacher.workspaceId,
        suffix,
        name: `w${name}${tag()}`,
        code: `HV${tag()}`,
      }),
    );
  const [active, paused, gone] = people as [Person, Person, Person];
  const activeMember = await m03Membership(owner, {
    workspaceId: teacher.workspaceId,
    classId: klass.id,
    studentId: active.student.id,
    joinedAt: new Date("2026-01-01T00:00:00Z"),
  });
  await m03Membership(owner, {
    workspaceId: teacher.workspaceId,
    classId: klass.id,
    studentId: paused.student.id,
    joinedAt: new Date("2026-01-01T00:00:00Z"),
    history: [{ toStatus: "PAUSED", at: new Date(Date.now() - 3 * DAY) }],
  });
  await m03Membership(owner, {
    workspaceId: teacher.workspaceId,
    classId: klass.id,
    studentId: gone.student.id,
    joinedAt: new Date("2026-01-01T00:00:00Z"),
    history: [{ toStatus: "WITHDRAWN", at: new Date("2026-02-01T00:00:00Z") }],
  });
  return { klass, active, paused, gone, activeMember };
}

describe("M04 worker — chia sẻ tài liệu", () => {
  it("báo học viên đang học/tạm nghỉ, bỏ chia sẻ đã thu hồi, mở đúng tab", async () => {
    const { klass, active, paused, activeMember } = await classWithStudents();
    const one = await m04Document(owner, {
      workspaceId: teacher.workspaceId,
      teacherId: teacher.userId,
    });
    const two = await m04Document(owner, {
      workspaceId: teacher.workspaceId,
      teacherId: teacher.userId,
    });
    const live = await m04Share(owner, {
      workspaceId: teacher.workspaceId,
      teacherId: teacher.userId,
      versionId: one.version.id,
      classId: klass.id,
    });
    const revoked = await m04Share(owner, {
      workspaceId: teacher.workspaceId,
      teacherId: teacher.userId,
      versionId: two.version.id,
      classId: klass.id,
      revoked: true,
    });
    const event = await outbox(M04_EVENTS.documentShared, {
      classId: klass.id,
      shareIds: [live.id, revoked.id],
      actionId: `req-${tag()}`,
    });
    expect(await m04NotificationsForOutbox(event)).toBe(2);
    // Phát lại không tạo trùng.
    expect(await m04NotificationsForOutbox(event)).toBe(0);
    const notes = await notesOf(event.id);
    expect(notes.map((row) => row.userId).sort()).toEqual(
      [active.user.id, paused.user.id].sort(),
    );
    expect(notes[0]).toMatchObject({
      category: "DOCUMENT",
      kind: "document_shared",
      targetType: "Classroom",
      targetId: klass.id,
      params: { classId: klass.id, count: 1 },
    });
    expect(await m04EmailsForOutbox(event)).toEqual([]);
    const note = notes.find((row) => row.userId === active.user.id)!;
    expect(
      (await readNotifications(studentActor(active), { id: note.id })).href,
    ).toBe(`/hocvien/lop-hoc/${activeMember.id}?tab=chuong-trinh`);

    // Mọi chia sẻ đã thu hồi lúc gửi → không báo.
    const gone = await outbox(M04_EVENTS.documentShared, {
      classId: klass.id,
      shareIds: [revoked.id],
      actionId: `req-${tag()}`,
    });
    expect(await m04NotificationsForOutbox(gone)).toBe(0);
  });

  it("chia sẻ hẹn bắt đầu chỉ báo khi tới giờ, đúng một lần", async () => {
    const { klass, active } = await classWithStudents();
    const doc = await m04Document(owner, {
      workspaceId: teacher.workspaceId,
      teacherId: teacher.userId,
    });
    const share = await m04Share(owner, {
      workspaceId: teacher.workspaceId,
      teacherId: teacher.userId,
      versionId: doc.version.id,
      classId: klass.id,
      startsAt: new Date(Date.now() + DAY),
    });
    const first = await outbox(M04_EVENTS.documentShared, {
      classId: klass.id,
      shareIds: [share.id],
      actionId: `req-${tag()}`,
    });
    // Chưa tới giờ: học viên chưa đọc được nên chưa báo.
    expect(await m04NotificationsForOutbox(first)).toBe(0);

    // Tới giờ (lúc tạo vẫn trước giờ bắt đầu hơn 1 phút).
    const startsAt = new Date(Date.now() - 2 * MIN);
    await owner.documentShare.update({
      where: { id: share.id },
      data: { startsAt, createdAt: new Date(startsAt.getTime() - DAY) },
    });
    // Lượt đầu (sự kiện lúc chia sẻ) không báo chia sẻ hẹn giờ, kể cả phát muộn.
    expect(await m04NotificationsForOutbox(first)).toBe(0);
    await Promise.all([
      emitShareStarts(`it:${tag()}`),
      emitShareStarts(`it:${tag()}`),
    ]);
    await emitShareStarts(`it:${tag()}`);
    const started = await owner.outboxEvent.findMany({
      where: {
        type: M04_EVENTS.documentShared,
        payload: { path: ["classId"], equals: klass.id },
        dedupeKey: { contains: ":start:" },
      },
    });
    expect(started).toHaveLength(1);
    expect(started[0]!.payload).toMatchObject({ shareIds: [share.id] });
    expect(await m04NotificationsForOutbox(started[0]!)).toBe(2);
    expect((await notesOf(started[0]!.id)).map((row) => row.userId)).toContain(
      active.user.id,
    );
  });
});

describe("M04 worker — nhận xét buổi học (ADR 0013)", () => {
  /** Buổi đã dạy + nhận xét đã gửi cho học viên đang học (dựng bằng owner). */
  async function sentFeedback(
    extra: { hidden?: boolean; sent?: boolean } = {},
  ) {
    const context = await classWithStudents();
    const lesson = await m03Lesson(owner, {
      workspaceId: teacher.workspaceId,
      classId: context.klass.id,
      teacherId: teacher.userId,
      startsAt: pastLessonStart(),
      status: "COMPLETED",
    });
    const sent = extra.sent ?? true;
    const feedback = await owner.lessonFeedback.create({
      data: {
        workspaceId: teacher.workspaceId,
        lessonId: lesson.id,
        membershipId: context.activeMember.id,
        createdById: teacher.userId,
        rating: "GREAT",
        tags: ["active"],
        message: "Phát âm tiến bộ rõ.",
        ...(sent
          ? {
              sentRating: "GREAT",
              sentTags: ["active"],
              sentMessage: "Phát âm tiến bộ rõ.",
              sentAt: new Date(),
              sentById: teacher.userId,
              sendCount: 1,
            }
          : {}),
        hiddenAt: extra.hidden ? new Date() : null,
      },
    });
    return { ...context, lesson, feedback };
  }

  it("gửi → chỉ học viên được nhận xét; mở đúng tab Nhận xét; email có liên kết buổi", async () => {
    const { klass, active, activeMember, lesson, feedback } =
      await sentFeedback();
    const event = await outbox(M04_EVENTS.feedbackSent, {
      classId: klass.id,
      lessonId: lesson.id,
      feedbackIds: [feedback.id],
    });
    expect(await m04NotificationsForOutbox(event)).toBe(1);
    const [note] = await notesOf(event.id);
    expect(note).toMatchObject({
      userId: active.user.id,
      category: "FEEDBACK",
      kind: "lesson_feedback_sent",
      targetType: "Membership",
      targetId: activeMember.id,
      params: { classId: klass.id, code: lesson.code },
    });
    expect(
      (await readNotifications(studentActor(active), { id: note!.id })).href,
    ).toBe(`/hocvien/lop-hoc/${activeMember.id}?tab=nhan-xet`);

    const emails = await m04EmailsForOutbox(event);
    expect(emails).toHaveLength(1);
    expect(emails[0]!.to).toBe(active.user.email);
    expect(emails[0]!.text).toContain(
      `/hocvien/lop-hoc/${activeMember.id}?tab=nhan-xet&buoi=${lesson.id}`,
    );

    const updated = await outbox(M04_EVENTS.feedbackUpdated, {
      classId: klass.id,
      lessonId: lesson.id,
      feedbackIds: [feedback.id],
    });
    expect(await m04NotificationsForOutbox(updated)).toBe(1);
    expect((await notesOf(updated.id))[0]!.kind).toBe(
      "lesson_feedback_updated",
    );
  });

  it("bản chưa gửi hoặc đã ẩn (buổi hủy) không báo", async () => {
    for (const extra of [{ sent: false }, { hidden: true }]) {
      const { klass, lesson, feedback } = await sentFeedback(extra);
      const event = await outbox(M04_EVENTS.feedbackSent, {
        classId: klass.id,
        lessonId: lesson.id,
        feedbackIds: [feedback.id],
      });
      expect(await m04NotificationsForOutbox(event)).toBe(0);
      expect(await m04EmailsForOutbox(event)).toEqual([]);
    }
  });

  it("workspace bị khóa: học viên không nhận thông báo", async () => {
    const { klass, lesson, feedback } = await sentFeedback();
    await owner.workspace.update({
      where: { id: teacher.workspaceId },
      data: { status: "LOCKED" },
    });
    try {
      const event = await outbox(M04_EVENTS.feedbackSent, {
        classId: klass.id,
        lessonId: lesson.id,
        feedbackIds: [feedback.id],
      });
      expect(await m04NotificationsForOutbox(event)).toBe(0);
    } finally {
      await owner.workspace.update({
        where: { id: teacher.workspaceId },
        data: { status: "ACTIVE" },
      });
    }
  });

  it("lượt mỗi phút chỉ còn báo chia sẻ tới giờ", async () => {
    const result = await runM04ShareStarts(ids.requestId);
    expect(result).toEqual({ shares: expect.any(Object) });
  });
});

describe("M04 worker — lưu trữ", () => {
  it("tệp bị từ chối báo người tải lên và mở trang tài liệu", async () => {
    const doc = await m04Document(owner, {
      workspaceId: teacher.workspaceId,
      teacherId: teacher.userId,
      assetStatus: "REJECTED",
    });
    await owner.mediaAsset.update({
      where: { id: doc.asset.id },
      data: { rejectionCode: "TYPE_MISMATCH" },
    });
    const event = await outbox(M04_EVENTS.objectRejected, {
      assetId: doc.asset.id,
      purpose: "DOCUMENT_FILE",
      uploaderId: teacher.userId,
      code: "TYPE_MISMATCH",
    });
    expect(await m04NotificationsForOutbox(event)).toBe(1);
    const [note] = await notesOf(event.id);
    expect(note).toMatchObject({
      category: "STORAGE",
      kind: "object_rejected",
      targetType: "MediaAsset",
      params: {},
    });
    expect(
      (await readNotifications(teacherActor(), { id: note!.id })).href,
    ).toBe(`/giaovien/tai-lieu/${doc.document.id}`);

    // Lỗi kỹ thuật dùng chuỗi riêng.
    const broken = await m04Asset(owner, {
      workspaceId: teacher.workspaceId,
      teacherId: teacher.userId,
      status: "REJECTED",
    });
    await owner.mediaAsset.update({
      where: { id: broken.id },
      data: { rejectionCode: "PROCESSING_FAILED" },
    });
    const failed = await outbox(M04_EVENTS.objectRejected, {
      assetId: broken.id,
      uploaderId: teacher.userId,
      code: "PROCESSING_FAILED",
    });
    expect(await m04NotificationsForOutbox(failed)).toBe(1);
    expect((await notesOf(failed.id))[0]!.kind).toBe("object_failed");

    // Người tải lên không phải chủ workspace → không gửi ai.
    const stranger = await outbox(M04_EVENTS.objectRejected, {
      assetId: broken.id,
      uploaderId: "someone-else",
      code: "PROCESSING_FAILED",
    });
    expect(await m04NotificationsForOutbox(stranger)).toBe(0);
  });

  it("quota: web ở 80/90/100, email chỉ 90/100, bỏ qua khi đã dọn bớt", async () => {
    const usage = await owner.workspaceUsage.findUniqueOrThrow({
      where: { workspaceId: teacher.workspaceId },
    });
    const limit = await owner.workspaceLimit.findUniqueOrThrow({
      where: { workspaceId: teacher.workspaceId },
    });
    const setUsed = (percent: number) =>
      owner.workspaceUsage.update({
        where: { workspaceId: teacher.workspaceId },
        data: {
          readyBytes: (limit.storageBytes * BigInt(percent)) / 100n,
        },
      });
    try {
      await setUsed(95);
      const at80 = await outbox(M04_EVENTS.quotaThreshold, {
        threshold: 80,
        cycle: "2026-12-10",
      });
      expect(await m04NotificationsForOutbox(at80)).toBe(1);
      expect(await m04EmailsForOutbox(at80)).toEqual([]);
      const at90 = await outbox(M04_EVENTS.quotaThreshold, {
        threshold: 90,
        cycle: "2026-12-10",
      });
      expect(await m04NotificationsForOutbox(at90)).toBe(1);
      const [note] = await notesOf(at90.id);
      expect(note).toMatchObject({
        userId: teacher.userId,
        kind: "quota_90",
        targetType: "WorkspaceStorage",
        params: { count: 90 },
      });
      expect(
        (await readNotifications(teacherActor(), { id: note!.id })).href,
      ).toBe("/giaovien/tai-lieu");
      const emails = await m04EmailsForOutbox(at90);
      expect(emails).toHaveLength(1);
      expect(emails[0]!.to).toBe(ids.email("worker"));
      expect(emails[0]!.text).toContain("95%");
      expect(emails[0]!.text).toContain("/giaovien/tai-lieu");
      expect(emails[0]!.text).not.toMatch(/X-Amz|Signature=/);

      // Đã dọn xuống dưới ngưỡng trước khi gửi → không báo.
      await setUsed(50);
      const at100 = await outbox(M04_EVENTS.quotaThreshold, {
        threshold: 100,
        cycle: "2026-12-10",
      });
      expect(await m04NotificationsForOutbox(at100)).toBe(0);
      expect(await m04EmailsForOutbox(at100)).toEqual([]);
    } finally {
      await owner.workspaceUsage.update({
        where: { workspaceId: teacher.workspaceId },
        data: { readyBytes: usage.readyBytes },
      });
    }
  });
});
