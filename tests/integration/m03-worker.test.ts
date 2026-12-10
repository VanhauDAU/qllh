import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@qllh/database";
import {
  cancelLesson,
  editMyAbsence,
  m03EmailsForOutbox,
  m03NotificationsForOutbox,
  M03_EVENTS,
  openMyDispute,
  pauseBucket,
  provisionTeacher,
  readNotifications,
  reminderRange,
  resolveDispute,
  reviewAbsence,
  runM03DailyJobs,
  runM03ReminderSweep,
  saveLessonAttendance,
  submitAbsences,
  updateLesson,
  voidAttendance,
  withdrawMyAbsence,
  withdrawMyDispute,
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

// ---------------------------------------------------------------------------
// Báo vắng, điểm danh, đối soát (thiết kế 12.3 — bảng N22, SQ-M03-05)
// ---------------------------------------------------------------------------

const ATTENDANCE_TYPES = [
  M03_EVENTS.absenceSubmitted,
  M03_EVENTS.absenceEdited,
  M03_EVENTS.absenceWithdrawn,
  M03_EVENTS.absenceNeedsReconfirm,
  M03_EVENTS.absenceApproved,
  M03_EVENTS.absenceRejected,
  M03_EVENTS.absenceDecisionChanged,
  M03_EVENTS.attendanceRecorded,
  M03_EVENTS.attendanceCorrected,
  M03_EVENTS.attendanceVoided,
  M03_EVENTS.disputeOpened,
  M03_EVENTS.disputeWithdrawn,
  M03_EVENTS.disputeResolved,
];

/** Sự kiện outbox mới nhất theo loại và một khóa payload. */
async function lastEvent(type: string, key: string, value: string) {
  const rows = await owner.outboxEvent.findMany({
    where: { type, payload: { path: [key], equals: value } },
    orderBy: { occurredAt: "desc" },
    take: 1,
  });
  expect(rows[0], `${type} ${key}=${value}`).toBeDefined();
  return rows[0]!;
}

async function notesOf(eventId: string) {
  return owner.notification.findMany({
    where: { outboxEventId: eventId },
    orderBy: { kind: "asc" },
  });
}

describe("absence, attendance and dispute notifications (N22)", () => {
  const teacherActor = () => ({
    id: a.userId,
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

  async function setup(names: [string, string]) {
    const klass = await m03Class(owner, {
      workspaceId: a.workspaceId,
      teacherId: a.userId,
      tag: tag(),
      meetingUrl: MEETING,
    });
    // `vi`: chưa có hồ sơ → email đủ ba ngôn ngữ; `en`: hồ sơ chọn tiếng Anh.
    const vi = await m03Student(owner, {
      workspaceId: a.workspaceId,
      suffix,
      name: names[0],
      code: `HV${tag()}`,
    });
    const en = await m03Student(owner, {
      workspaceId: a.workspaceId,
      suffix,
      name: names[1],
      code: `HV${tag()}`,
    });
    await owner.userProfile.create({
      data: { userId: en.user.id, locale: "en" },
    });
    const joinedAt = new Date("2026-01-01T00:00:00Z");
    const viMember = await m03Membership(owner, {
      workspaceId: a.workspaceId,
      classId: klass.id,
      studentId: vi.student.id,
      joinedAt,
    });
    const enMember = await m03Membership(owner, {
      workspaceId: a.workspaceId,
      classId: klass.id,
      studentId: en.student.id,
      joinedAt,
    });
    return { klass, vi, en, viMember, enMember };
  }

  it("absence submitted → teacher; reviewed → student; rescheduled → reconfirm", async () => {
    const { klass, vi, en, viMember, enMember } = await setup([
      "nabs1",
      "nabs2",
    ]);
    const lesson = (days: number) =>
      m03Lesson(owner, {
        workspaceId: a.workspaceId,
        classId: klass.id,
        teacherId: a.userId,
        startsAt: new Date(Date.now() + days * DAY),
        meetingUrl: MEETING,
      });
    const first = await lesson(20);
    const second = await lesson(21);
    const third = await lesson(22);

    // Học viên gửi báo vắng hai buổi: giáo viên nhận web, không email.
    const made = await submitAbsences(studentActor(vi), {
      membershipId: viMember.id,
      lessonIds: [first.id, second.id],
      reason: "Em đi khám bệnh",
    });
    expect(made).toHaveLength(2);
    for (const row of made) {
      const event = await lastEvent(
        M03_EVENTS.absenceSubmitted,
        "requestId",
        row.id,
      );
      expect(await m03NotificationsForOutbox(event)).toBe(1);
      expect(await m03NotificationsForOutbox(event)).toBe(0);
      expect(await notesOf(event.id)).toMatchObject([
        {
          userId: a.userId,
          category: "ATTENDANCE",
          kind: "absence_submitted",
          targetType: "AbsenceRequest",
          targetId: row.id,
        },
      ]);
      expect(await m03EmailsForOutbox(event)).toEqual([]);
    }
    // Mở thông báo: giáo viên tới tab báo vắng của màn Điểm danh.
    const [teacherNote] = await owner.notification.findMany({
      where: {
        userId: a.userId,
        kind: "absence_submitted",
        targetId: made[0]!.id,
      },
    });
    expect(
      (await readNotifications(teacherActor(), { id: teacherNote!.id })).href,
    ).toBe("/giaovien/diem-danh?tab=bao-vang");

    // Duyệt không phản hồi: chỉ web cho học viên.
    const [approveRow, rejectRow] = made;
    await reviewAbsence(teacherActor(), approveRow!.id, {
      expectedVersion: approveRow!.version,
      decision: "APPROVED",
    });
    const approved = await lastEvent(
      M03_EVENTS.absenceApproved,
      "requestId",
      approveRow!.id,
    );
    expect(await m03NotificationsForOutbox(approved)).toBe(1);
    expect(await notesOf(approved.id)).toMatchObject([
      {
        userId: vi.user.id,
        kind: "absence_approved",
        targetType: "Membership",
        targetId: viMember.id,
      },
    ]);
    expect(await m03EmailsForOutbox(approved)).toEqual([]);
    const [studentNote] = await notesOf(approved.id);
    expect(
      (await readNotifications(studentActor(vi), { id: studentNote!.id })).href,
    ).toBe(`/hocvien/lop-hoc/${viMember.id}?tab=bao-vang`);

    // Từ chối: web + email ba locale kèm lý do, link trang lớp, không link họp.
    await reviewAbsence(teacherActor(), rejectRow!.id, {
      expectedVersion: rejectRow!.version,
      decision: "REJECTED",
      rejectReason: "Buổi kiểm tra giữa kỳ",
    });
    const rejected = await lastEvent(
      M03_EVENTS.absenceRejected,
      "requestId",
      rejectRow!.id,
    );
    expect(await m03NotificationsForOutbox(rejected)).toBe(1);
    const [rejectMail] = await m03EmailsForOutbox(rejected);
    expect(rejectMail!.to).toBe(vi.user.email);
    expect(rejectMail!.subject.length).toBeLessThanOrEqual(200);
    expect(rejectMail!.text).toContain("Buổi kiểm tra giữa kỳ");
    expect(rejectMail!.text).toContain("chưa được chấp nhận");
    expect(rejectMail!.text).toContain("was not accepted");
    expect(rejectMail!.text).toContain("未通过");
    expect(rejectMail!.text).toContain(
      `/hocvien/lop-hoc/${viMember.id}?tab=bao-vang`,
    );
    expect(rejectMail!.text).not.toContain(MEETING);
    expect(rejectMail!.text).not.toContain("Em đi khám bệnh");

    // Duyệt kèm phản hồi (R-14): email chỉ tiếng Anh theo hồ sơ học viên.
    const [enAbsence] = await submitAbsences(studentActor(en), {
      membershipId: enMember.id,
      lessonIds: [third.id],
      reason: "Family trip",
    });
    await reviewAbsence(teacherActor(), enAbsence!.id, {
      expectedVersion: enAbsence!.version,
      decision: "APPROVED",
      reviewNote: "Nhớ xem lại bài 5 / Please review lesson 5",
    });
    const enApproved = await lastEvent(
      M03_EVENTS.absenceApproved,
      "requestId",
      enAbsence!.id,
    );
    const [enMail] = await m03EmailsForOutbox(enApproved);
    expect(enMail!.to).toBe(en.user.email);
    expect(enMail!.subject).toBe(
      `QLLH · Absence request approved · ${klass.name}`,
    );
    expect(enMail!.text).toContain("Please review lesson 5");
    expect(enMail!.text).not.toContain("Báo vắng");
    expect(enMail!.text).not.toContain("请假");

    // Thư cũ không gửi khi trạng thái đã đổi (đọc lại lúc gửi).
    await owner.absenceRequest.update({
      where: { id: enAbsence!.id },
      data: { status: "WITHDRAWN" },
    });
    expect(await m03EmailsForOutbox(enApproved)).toEqual([]);

    // Học viên sửa rồi rút báo vắng: giáo viên nhận web mỗi lần, không email.
    const [draft] = await submitAbsences(studentActor(vi), {
      membershipId: viMember.id,
      lessonIds: [third.id],
      reason: "Em bận",
    });
    const edited = await editMyAbsence(studentActor(vi), draft!.id, {
      membershipId: viMember.id,
      expectedVersion: draft!.version,
      reason: "Em bận việc gia đình",
    });
    const editEvent = await lastEvent(
      M03_EVENTS.absenceEdited,
      "requestId",
      draft!.id,
    );
    expect(await m03NotificationsForOutbox(editEvent)).toBe(1);
    expect((await notesOf(editEvent.id))[0]?.kind).toBe("absence_edited");
    await withdrawMyAbsence(studentActor(vi), draft!.id, {
      membershipId: viMember.id,
      expectedVersion: edited.version,
    });
    const withdrawEvent = await lastEvent(
      M03_EVENTS.absenceWithdrawn,
      "requestId",
      draft!.id,
    );
    expect(await m03NotificationsForOutbox(withdrawEvent)).toBe(1);
    expect(await notesOf(withdrawEvent.id)).toMatchObject([
      { userId: a.userId, kind: "absence_withdrawn" },
    ]);
    expect(await m03EmailsForOutbox(withdrawEvent)).toEqual([]);
    // Sự kiện sửa cũ không còn báo khi báo vắng đã rút.
    await owner.notification.deleteMany({
      where: { outboxEventId: editEvent.id },
    });
    expect(await m03NotificationsForOutbox(editEvent)).toBe(0);

    // Buổi đổi giờ sau khi báo vắng: giáo viên (web) + học viên (web + email).
    const localDate = new Intl.DateTimeFormat("en-CA", {
      timeZone: first.timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(first.startsAt);
    await updateLesson(teacherActor(), first.id, {
      expectedVersion: first.version,
      localDate,
      startLocal: "06:15",
    });
    const reconfirm = await lastEvent(
      M03_EVENTS.absenceNeedsReconfirm,
      "requestId",
      approveRow!.id,
    );
    expect(await m03NotificationsForOutbox(reconfirm)).toBe(2);
    expect(
      (await notesOf(reconfirm.id)).map((row) => [row.userId, row.kind]),
    ).toEqual([
      [a.userId, "absence_needs_reconfirm"],
      [vi.user.id, "absence_reconfirm"],
    ]);
    const [reconfirmMail] = await m03EmailsForOutbox(reconfirm);
    expect(reconfirmMail!.to).toBe(vi.user.email);
    expect(reconfirmMail!.text).toContain("xác nhận lại");
    expect(reconfirmMail!.text).toContain("06:15");
    expect(reconfirmMail!.text).not.toContain(MEETING);
  });

  it("attendance recorded/corrected/voided and disputes opened/withdrawn/resolved", async () => {
    const { klass, vi, en, viMember, enMember } = await setup([
      "natt1",
      "natt2",
    ]);
    const past = await m03Lesson(owner, {
      workspaceId: a.workspaceId,
      classId: klass.id,
      teacherId: a.userId,
      startsAt: new Date(Date.now() - 2 * 3_600_000),
      minutes: 60,
      meetingUrl: MEETING,
    });

    // Lưu lần đầu: mỗi học viên một thông báo web, không email.
    await saveLessonAttendance(teacherActor(), past.id, {
      expectedAttendanceVersion: 0,
      entries: [
        { membershipId: viMember.id, status: "PRESENT" },
        { membershipId: enMember.id, status: "PRESENT" },
      ],
    });
    const recorded = await lastEvent(
      M03_EVENTS.attendanceRecorded,
      "lessonId",
      past.id,
    );
    expect(await m03NotificationsForOutbox(recorded)).toBe(2);
    expect(
      (await notesOf(recorded.id)).every(
        (row) => row.kind === "attendance_recorded",
      ),
    ).toBe(true);
    expect(await m03EmailsForOutbox(recorded)).toEqual([]);

    // Sửa kết quả đã có: chỉ người bị sửa nhận web + email.
    await saveLessonAttendance(teacherActor(), past.id, {
      expectedAttendanceVersion: 1,
      reason: "Bạn vào muộn",
      entries: [
        { membershipId: viMember.id, status: "PRESENT" },
        { membershipId: enMember.id, status: "LATE", lateMinutes: 15 },
      ],
    });
    const corrected = await lastEvent(
      M03_EVENTS.attendanceCorrected,
      "lessonId",
      past.id,
    );
    expect(await m03NotificationsForOutbox(corrected)).toBe(1);
    expect(await notesOf(corrected.id)).toMatchObject([
      {
        userId: en.user.id,
        kind: "attendance_corrected",
        targetId: enMember.id,
      },
    ]);
    const [correctedMail] = await m03EmailsForOutbox(corrected);
    expect(correctedMail!.to).toBe(en.user.email);
    expect(correctedMail!.text).toContain("Current result: Late");
    expect(correctedMail!.text).toContain(
      `/hocvien/lop-hoc/${enMember.id}?tab=chuyen-can`,
    );

    // Đối soát mở/rút → giáo viên (web); không email.
    const viResult = await owner.attendance.findFirstOrThrow({
      where: { roster: { lessonId: past.id, membershipId: viMember.id } },
    });
    const opened = await openMyDispute(studentActor(vi), {
      membershipId: viMember.id,
      attendanceId: viResult.id,
      body: "Em vào muộn 10 phút",
    });
    const openEvent = await lastEvent(
      M03_EVENTS.disputeOpened,
      "disputeId",
      opened.id,
    );
    expect(await m03NotificationsForOutbox(openEvent)).toBe(1);
    expect(await notesOf(openEvent.id)).toMatchObject([
      {
        userId: a.userId,
        kind: "dispute_opened",
        targetType: "AttendanceDispute",
        targetId: opened.id,
      },
    ]);
    expect(await m03EmailsForOutbox(openEvent)).toEqual([]);
    const [disputeNote] = await notesOf(openEvent.id);
    expect(
      (await readNotifications(teacherActor(), { id: disputeNote!.id })).href,
    ).toBe("/giaovien/diem-danh?tab=doi-soat");

    await withdrawMyDispute(studentActor(vi), opened.id, {
      membershipId: viMember.id,
    });
    const withdrawn = await lastEvent(
      M03_EVENTS.disputeWithdrawn,
      "disputeId",
      opened.id,
    );
    expect(await m03NotificationsForOutbox(withdrawn)).toBe(1);
    expect((await notesOf(withdrawn.id))[0]?.kind).toBe("dispute_withdrawn");
    expect(await m03EmailsForOutbox(withdrawn)).toEqual([]);
    // Sự kiện mở cũ không còn báo khi đối soát đã rút.
    await owner.notification.deleteMany({
      where: { outboxEventId: openEvent.id },
    });
    expect(await m03NotificationsForOutbox(openEvent)).toBe(0);

    // Trả lời kèm sửa: một thư đối soát (không thêm thư "đã sửa").
    const again = await openMyDispute(studentActor(vi), {
      membershipId: viMember.id,
      attendanceId: viResult.id,
      body: "Em vào muộn 10 phút",
    });
    await resolveDispute(teacherActor(), again.id, {
      changed: true,
      response: "Thầy đã sửa thành đi muộn.",
      correction: { status: "LATE", lateMinutes: 10 },
    });
    const viaDispute = await lastEvent(
      M03_EVENTS.attendanceCorrected,
      "lessonId",
      past.id,
    );
    expect(viaDispute.id).not.toBe(corrected.id);
    expect(await m03NotificationsForOutbox(viaDispute)).toBe(0);
    expect(await m03EmailsForOutbox(viaDispute)).toEqual([]);
    const resolved = await lastEvent(
      M03_EVENTS.disputeResolved,
      "disputeId",
      again.id,
    );
    expect(await m03NotificationsForOutbox(resolved)).toBe(1);
    expect(await notesOf(resolved.id)).toMatchObject([
      { userId: vi.user.id, kind: "dispute_resolved_changed" },
    ]);
    const [resolvedMail] = await m03EmailsForOutbox(resolved);
    expect(resolvedMail!.to).toBe(vi.user.email);
    expect(resolvedMail!.text).toContain("Thầy đã sửa thành đi muộn.");
    expect(resolvedMail!.text).toContain("Kết quả hiện tại: Đi muộn");
    expect(resolvedMail!.text).toContain("当前结果：迟到");
    const [resolvedNote] = await notesOf(resolved.id);
    expect(
      (await readNotifications(studentActor(vi), { id: resolvedNote!.id }))
        .href,
    ).toBe(`/hocvien/lop-hoc/${viMember.id}?tab=chuyen-can`);

    // Vô hiệu: web + email, không lộ lý do nội bộ.
    const enResult = await owner.attendance.findFirstOrThrow({
      where: { roster: { lessonId: past.id, membershipId: enMember.id } },
    });
    await voidAttendance(teacherActor(), enResult.id, {
      reason: "Ghi nhầm người — nội bộ",
    });
    const voided = await lastEvent(
      M03_EVENTS.attendanceVoided,
      "attendanceId",
      enResult.id,
    );
    expect(await m03NotificationsForOutbox(voided)).toBe(1);
    const [voidMail] = await m03EmailsForOutbox(voided);
    expect(voidMail!.to).toBe(en.user.email);
    expect(voidMail!.text).toContain("voided");
    expect(voidMail!.text).not.toContain("nội bộ");
  });

  it("never puts meeting links, internal notes or tokens in payloads or emails", async () => {
    const events = await owner.outboxEvent.findMany({
      where: {
        type: { in: ATTENDANCE_TYPES },
        payload: { path: ["workspaceId"], equals: a.workspaceId },
      },
    });
    expect(events.length).toBeGreaterThanOrEqual(12);
    // Mọi loại trừ đổi quyết định đều xuất hiện trong kịch bản trên.
    expect(new Set(events.map((row) => row.type))).toEqual(
      new Set(
        ATTENDANCE_TYPES.filter(
          (type) => type !== M03_EVENTS.absenceDecisionChanged,
        ),
      ),
    );
    for (const event of events) {
      const payload = JSON.stringify(event.payload);
      expect(payload).not.toContain("meet.example");
      expect(payload).not.toMatch(/https?:\/\//);
      for (const mail of await m03EmailsForOutbox(event)) {
        expect(mail.text).not.toContain("meet.example");
        expect(mail.text).not.toMatch(/token=|[?&]t=/i);
        expect(mail.text).not.toContain("nội bộ");
        for (const url of mail.text.match(/https?:\/\/\S+/g) ?? [])
          expect(
            url.startsWith(
              `${process.env.BETTER_AUTH_URL ?? "http://localhost:3000"}/hocvien/`,
            ),
          ).toBe(true);
      }
    }
  });
});
