import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@qllh/database";
import {
  cancelLesson,
  m03EmailsForOutbox,
  m03NotificationsForOutbox,
  M03_EVENTS,
  pauseBucket,
  provisionTeacher,
  reminderRange,
  runM03DailyJobs,
  runM03ReminderSweep,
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
 * Worker M03 (M03-07): sweeper nhắc lịch chống trùng theo ReminderDispatch,
 * nhắc lại sau khi đổi giờ, thông báo/email đọc lại trạng thái lúc gửi, email
 * không chứa link họp, nhắc tạm nghỉ dài theo bucket.
 *
 * Sweeper chạy với mốc giờ năm 2031 để không chạm dữ liệu dev dùng chung.
 */
const suffix = randomUUID().slice(0, 8);
const ids = fixtureIds(suffix);
let seq = 0;
const tag = () => `${suffix.slice(0, 4)}${String(seq++).padStart(3, "0")}`;
const phone = () =>
  `+849${String(Date.now()).slice(-6)}${String(seq++).padStart(2, "0")}`;
const MEETING = "https://meet.example.invalid/m03-worker-room";
const MIN = 60_000;
const DAY = 86_400_000;
const AT = new Date("2031-03-10T00:00:00.000Z");

type Teacher = { userId: string; workspaceId: string };
let a: Teacher;
let b: Teacher;
let adminId: string;

async function provision(name: string) {
  return provisionTeacher(
    { id: adminId, role: "ADMIN", requestId: ids.requestId },
    {
      name: `Giáo viên ${name}`,
      email: ids.email(name),
      phoneE164: phone(),
      workspaceName: `M03W ${name} ${suffix}`,
      workspaceSlug: `it-${name}-${suffix}`,
    },
  );
}

async function outboxFor(type: string, lessonId: string) {
  const rows = await owner.outboxEvent.findMany({
    where: { type, payload: { path: ["lessonId"], equals: lessonId } },
    orderBy: { occurredAt: "asc" },
  });
  return rows;
}

beforeAll(async () => {
  adminId = await fixtureAdmin(suffix);
  a = await provision("m03wa");
  b = await provision("m03wb");
});

afterAll(async () => {
  await cleanupFixtures(suffix);
  await owner.$disconnect();
  await db.$disconnect();
});

describe("reminder window", () => {
  it("scans (offset − 10 min, offset] and never before now", () => {
    const range = reminderRange(AT, 24 * 60);
    expect(range.lte.getTime() - AT.getTime()).toBe(24 * 60 * MIN);
    expect(range.lte.getTime() - range.gt.getTime()).toBe(10 * MIN);
    expect(reminderRange(AT, 5).gt).toEqual(AT);
  });

  it("buckets long pauses per configured period", () => {
    const since = new Date(AT.getTime() - 65 * DAY);
    expect(pauseBucket(since, AT, 30)).toBe(2);
  });
});

describe("reminder sweep (SCHEDULE reminders, thiết kế 12.3/14)", () => {
  it("reminds active students and the teacher once per lesson version", async () => {
    const klass = await m03Class(owner, {
      workspaceId: a.workspaceId,
      teacherId: a.userId,
      tag: tag(),
      meetingUrl: MEETING,
    });
    const active = await m03Student(owner, {
      workspaceId: a.workspaceId,
      suffix,
      name: "wact",
      code: `HV${tag()}`,
    });
    const paused = await m03Student(owner, {
      workspaceId: a.workspaceId,
      suffix,
      name: "wpau",
      code: `HV${tag()}`,
    });
    await m03Membership(owner, {
      workspaceId: a.workspaceId,
      classId: klass.id,
      studentId: active.student.id,
      joinedAt: new Date("2026-01-01T00:00:00Z"),
    });
    await m03Membership(owner, {
      workspaceId: a.workspaceId,
      classId: klass.id,
      studentId: paused.student.id,
      joinedAt: new Date("2026-01-01T00:00:00Z"),
      history: [{ toStatus: "PAUSED", at: new Date("2026-02-01T00:00:00Z") }],
    });
    const base = {
      workspaceId: a.workspaceId,
      classId: klass.id,
      teacherId: a.userId,
    };
    const dayAhead = await m03Lesson(owner, {
      ...base,
      startsAt: new Date(AT.getTime() + 24 * 60 * MIN - 2 * MIN),
      meetingUrl: MEETING,
    });
    const soon = await m03Lesson(owner, {
      ...base,
      startsAt: new Date(AT.getTime() + 14 * MIN),
      minutes: 30,
      meetingUrl: MEETING,
    });
    const noLink = await m03Lesson(owner, {
      ...base,
      startsAt: new Date(AT.getTime() + 59 * MIN),
      minutes: 30,
    });
    // Buổi trực tiếp chưa có địa điểm ở workspace khác (tránh trùng giờ).
    const roomClass = await m03Class(owner, {
      workspaceId: b.workspaceId,
      teacherId: b.userId,
      tag: tag(),
      mode: "IN_PERSON",
    });
    const noRoom = await m03Lesson(owner, {
      workspaceId: b.workspaceId,
      classId: roomClass.id,
      teacherId: b.userId,
      startsAt: new Date(AT.getTime() + 24 * 60 * MIN - 3 * MIN),
      mode: "IN_PERSON",
    });

    const first = await runM03ReminderSweep(AT);
    expect(first.student_24h).toMatchObject({ lessons: 1, recipients: 1 });
    expect(first.student_15m).toMatchObject({ lessons: 1, recipients: 1 });
    expect(first.teacher_link_missing).toMatchObject({ lessons: 1 });
    expect(first.teacher_location_missing).toMatchObject({ lessons: 1 });

    const dispatched = await owner.reminderDispatch.findMany({
      where: { lessonId: { in: [dayAhead.id, soon.id, noLink.id, noRoom.id] } },
    });
    expect(
      dispatched
        .filter((row) => row.lessonId === dayAhead.id)
        .map((row) => row.kind)
        .sort(),
    ).toEqual(["STUDENT_24H_EMAIL", "STUDENT_24H_WEB"]);
    // Học viên tạm nghỉ không được nhắc.
    expect(dispatched.some((row) => row.userId === paused.user.id)).toBe(false);
    expect(dispatched.find((row) => row.lessonId === noRoom.id)?.userId).toBe(
      b.userId,
    );

    // Chạy lại cùng mốc: không nhắc trùng.
    const again = await runM03ReminderSweep(AT);
    for (const group of Object.values(again)) expect(group.recipients).toBe(0);

    // Phát thông báo + email từ outbox: đúng người, không lộ link họp.
    const [event] = await outboxFor(M03_EVENTS.lessonReminder, dayAhead.id);
    expect(event).toBeDefined();
    expect(JSON.stringify(event!.payload)).not.toContain("meet.example");
    expect(await m03NotificationsForOutbox(event!)).toBe(1);
    const note = await owner.notification.findFirst({
      where: { outboxEventId: event!.id },
    });
    expect(note).toMatchObject({
      userId: active.user.id,
      kind: "lesson_reminder",
      targetType: "Lesson",
      targetId: dayAhead.id,
    });
    const emails = await m03EmailsForOutbox(event!);
    expect(emails.map((mail) => mail.to)).toEqual([active.user.email]);
    expect(emails[0]!.text).not.toContain(MEETING);
    expect(emails[0]!.text).toContain(dayAhead.code);
    // Nhắc 15 phút chỉ có thông báo web.
    const [soonEvent] = await outboxFor(M03_EVENTS.lessonReminder, soon.id);
    expect(await m03EmailsForOutbox(soonEvent!)).toEqual([]);

    // Đổi giờ (version tăng): thư cũ không còn gửi, buổi được nhắc lại.
    await owner.lesson.update({
      where: { id: dayAhead.id },
      data: {
        startsAt: new Date(dayAhead.startsAt.getTime() + 3 * MIN),
        endsAt: new Date(dayAhead.endsAt.getTime() + 3 * MIN),
        version: { increment: 1 },
      },
    });
    expect(await m03EmailsForOutbox(event!)).toEqual([]);
    const later = await runM03ReminderSweep(new Date(AT.getTime() + 5 * MIN));
    expect(later.student_24h).toMatchObject({ lessons: 1, recipients: 1 });

    // Giáo viên bổ sung link trước khi phát: không còn báo thiếu link.
    const [linkEvent] = await outboxFor(M03_EVENTS.lessonReminder, noLink.id);
    const withLink = await m03Lesson(owner, {
      ...base,
      startsAt: new Date(AT.getTime() + 3 * DAY),
      meetingUrl: MEETING,
    });
    await owner.lesson.update({
      where: { id: noLink.id },
      data: {
        meetingUrlCipher: withLink.meetingUrlCipher,
        meetingUrlKeyVer: withLink.meetingUrlKeyVer,
      },
    });
    expect(await m03NotificationsForOutbox(linkEvent!)).toBe(0);
  });
});

describe("schedule and membership notifications", () => {
  it("notifies active and paused students when a lesson is cancelled", async () => {
    const klass = await m03Class(owner, {
      workspaceId: a.workspaceId,
      teacherId: a.userId,
      tag: tag(),
      meetingUrl: MEETING,
    });
    const one = await m03Student(owner, {
      workspaceId: a.workspaceId,
      suffix,
      name: "wcan1",
      code: `HV${tag()}`,
    });
    const two = await m03Student(owner, {
      workspaceId: a.workspaceId,
      suffix,
      name: "wcan2",
      code: `HV${tag()}`,
    });
    const gone = await m03Student(owner, {
      workspaceId: a.workspaceId,
      suffix,
      name: "wcan3",
      code: `HV${tag()}`,
    });
    await m03Membership(owner, {
      workspaceId: a.workspaceId,
      classId: klass.id,
      studentId: one.student.id,
      joinedAt: new Date("2026-01-01T00:00:00Z"),
    });
    const pausedMember = await m03Membership(owner, {
      workspaceId: a.workspaceId,
      classId: klass.id,
      studentId: two.student.id,
      joinedAt: new Date("2026-01-01T00:00:00Z"),
      history: [{ toStatus: "PAUSED", at: new Date(Date.now() - 40 * DAY) }],
    });
    await m03Membership(owner, {
      workspaceId: a.workspaceId,
      classId: klass.id,
      studentId: gone.student.id,
      joinedAt: new Date("2026-01-01T00:00:00Z"),
      history: [
        { toStatus: "WITHDRAWN", at: new Date("2026-02-01T00:00:00Z") },
      ],
    });
    const lesson = await m03Lesson(owner, {
      workspaceId: a.workspaceId,
      classId: klass.id,
      teacherId: a.userId,
      startsAt: new Date(AT.getTime() + 10 * DAY),
      meetingUrl: MEETING,
    });
    await cancelLesson(
      { id: a.userId, role: "TEACHER", requestId: ids.requestId },
      lesson.id,
      { expectedVersion: lesson.version, reason: "Giáo viên ốm" },
    );
    const [event] = await owner.outboxEvent.findMany({
      where: {
        type: M03_EVENTS.lessonCancelled,
        payload: { path: ["lessonIds"], array_contains: [lesson.id] },
      },
    });
    expect(event).toBeDefined();
    expect(await m03NotificationsForOutbox(event!)).toBe(2);
    const emails = await m03EmailsForOutbox(event!);
    expect(emails.map((mail) => mail.to).sort()).toEqual(
      [one.user.email, two.user.email].sort(),
    );
    expect(emails[0]!.text).toContain("Giáo viên ốm");
    expect(emails[0]!.text).not.toContain(MEETING);
    // Phát lại: không tạo thông báo trùng.
    expect(await m03NotificationsForOutbox(event!)).toBe(0);

    // Sự kiện trạng thái học viên: chỉ gửi khi trạng thái hiện tại khớp.
    const pausedEvent = {
      id: `it-m03-paused-${suffix}`,
      type: M03_EVENTS.membershipPaused,
      payload: { workspaceId: a.workspaceId, membershipId: pausedMember.id },
    };
    expect(await m03NotificationsForOutbox(pausedEvent)).toBe(1);
    expect((await m03EmailsForOutbox(pausedEvent))[0]?.to).toBe(two.user.email);
    const returnedEvent = {
      ...pausedEvent,
      id: `it-m03-returned-${suffix}`,
      type: M03_EVENTS.membershipReturned,
    };
    expect(await m03NotificationsForOutbox(returnedEvent)).toBe(0);

    // Job hằng ngày: nhắc giáo viên học viên tạm nghỉ quá 30 ngày, một lần/chu kỳ.
    const daily = await runM03DailyJobs();
    expect(daily.pauseReminders).toBeGreaterThanOrEqual(1);
    const reminder = await owner.outboxEvent.findFirst({
      where: {
        type: M03_EVENTS.pauseLongReminder,
        payload: { path: ["membershipId"], equals: pausedMember.id },
      },
    });
    expect(reminder).not.toBeNull();
    expect(await m03NotificationsForOutbox(reminder!)).toBe(1);
    const rerun = await runM03DailyJobs();
    const reminders = await owner.outboxEvent.count({
      where: {
        type: M03_EVENTS.pauseLongReminder,
        payload: { path: ["membershipId"], equals: pausedMember.id },
      },
    });
    expect(reminders).toBe(1);
    expect(rerun.failed).toBe(0);
  });
});
