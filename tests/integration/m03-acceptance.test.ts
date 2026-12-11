import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@qllh/database";
import { instantToLocal } from "@qllh/domain";
import {
  attendanceRate,
  cancelLesson,
  changeMembership,
  completeClass,
  createLesson,
  getLesson,
  getLessonAttendance,
  getStudent,
  issueClassInvitations,
  joinLesson,
  listMyAbsences,
  m03NotificationsForOutbox,
  M03_EVENTS,
  previewSchedule,
  provisionTeacher,
  publishLesson,
  readNotifications,
  restoreLesson,
  reviewAbsence,
  runM03DailyJobs,
  runM03ReminderSweep,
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

/*
 * Nghiệm thu M03-08: các tiêu chí AT-004/005/016/017/018 và race 15.2 mục 3, 8
 * chưa có bằng chứng ở các file test M03 khác. Mỗi nhóm dùng workspace riêng
 * để ràng buộc không trùng giờ (theo workspace) không chạm nhau.
 */
const suffix = randomUUID().slice(0, 8);
const ids = fixtureIds(suffix);
let seq = 0;
const tag = () => `${suffix.slice(0, 4)}${String(seq++).padStart(3, "0")}`;
const phone = () =>
  `+847${String(Date.now()).slice(-6)}${String(seq++).padStart(2, "0")}`;
const MEETING = "https://meet.example.invalid/m03-acceptance-room";
const MIN = 60_000;
const DAY = 86_400_000;
const JOINED = new Date("2026-01-01T00:00:00Z");
const TZ_VN = "Asia/Ho_Chi_Minh";
const today = () => instantToLocal(new Date(), "Asia/Ho_Chi_Minh").date;

type Teacher = { userId: string; workspaceId: string };
type Person = { id: string; email: string };
let adminId: string;

const teacherActor = (t: Teacher) => ({
  id: t.userId,
  role: "TEACHER" as const,
  requestId: ids.requestId,
});
const studentActor = (u: Person) => ({
  id: u.id,
  email: u.email,
  role: "STUDENT" as const,
  requestId: ids.requestId,
});

async function provision(name: string): Promise<Teacher> {
  return provisionTeacher(
    { id: adminId, role: "ADMIN", requestId: ids.requestId },
    {
      name: `Giáo viên ${name}`,
      email: ids.email(name),
      phoneE164: phone(),
      workspaceName: `M03 AT ${name} ${suffix}`,
      workspaceSlug: `it-${name}-${suffix}`,
    },
  );
}

/** Lớp + một học viên ACTIVE trong workspace của giáo viên. */
async function classWithStudent(
  t: Teacher,
  name: string,
  extra: { capacity?: number; mode?: "ONLINE" | "IN_PERSON" } = {},
) {
  const klass = await m03Class(owner, {
    workspaceId: t.workspaceId,
    teacherId: t.userId,
    tag: tag(),
    meetingUrl: extra.mode === "IN_PERSON" ? undefined : MEETING,
    ...extra,
  });
  const person = await m03Student(owner, {
    workspaceId: t.workspaceId,
    suffix,
    name,
    code: `HV${tag()}`,
  });
  const member = await m03Membership(owner, {
    workspaceId: t.workspaceId,
    classId: klass.id,
    studentId: person.student.id,
    joinedAt: JOINED,
  });
  return { klass, person, member };
}

beforeAll(async () => {
  adminId = await fixtureAdmin(suffix);
});

afterAll(async () => {
  await cleanupFixtures(suffix);
  await owner.$disconnect();
  await db.$disconnect();
});

describe("AT-016 múi giờ và cửa sổ vào lớp", () => {
  it("19:00 Asia/Ho_Chi_Minh là 21:00 Asia/Tokyo, cùng một instant", () => {
    const instant = new Date("2026-12-14T12:00:00.000Z");
    expect(instantToLocal(instant, "Asia/Ho_Chi_Minh").time).toBe("19:00");
    expect(instantToLocal(instant, "Asia/Tokyo").time).toBe("21:00");
  });

  it("mở từ −15 phút, đóng sau endsAt + 30 phút; buổi hủy/hoàn thành chặn vào", async () => {
    // Hai workspace để bốn buổi 15 phút không vi phạm ràng buộc trùng giờ.
    const early = await provision("m03at-join1");
    const late = await provision("m03at-join2");
    const one = await classWithStudent(early, "join1");
    const two = await classWithStudent(late, "join2");
    const now = Date.now();
    const lesson = (
      t: Teacher,
      classId: string,
      startsAt: number,
      status?: "SCHEDULED" | "CANCELLED" | "COMPLETED",
    ) =>
      m03Lesson(owner, {
        workspaceId: t.workspaceId,
        classId,
        teacherId: t.userId,
        startsAt: new Date(startsAt),
        minutes: 15,
        meetingUrl: MEETING,
        status,
      });
    // −16 phút trước giờ học: chưa mở.
    const notOpen = await lesson(early, one.klass.id, now + 16.5 * MIN);
    // Đã kết thúc hơn 30 phút: đã đóng.
    const closed = await lesson(early, one.klass.id, now - 46 * MIN);
    // −14 phút: đã mở; kết thúc 29 phút trước: vẫn mở.
    const openEarly = await lesson(late, two.klass.id, now + 14 * MIN);
    const openLate = await lesson(late, two.klass.id, now - 44 * MIN);
    // Buổi hủy (ngoài ràng buộc trùng giờ) và buổi đã hoàn thành.
    const cancelled = await lesson(
      early,
      one.klass.id,
      now + 5 * MIN,
      "CANCELLED",
    );
    const completed = await lesson(
      early,
      one.klass.id,
      now - 20 * MIN,
      "COMPLETED",
    );

    const join = (u: Person, lessonId: string) =>
      joinLesson(studentActor(u), lessonId);
    expect(await join(one.person.user, notOpen.id)).toEqual({
      outcome: "NOT_OPEN",
      url: null,
    });
    expect(await join(one.person.user, closed.id)).toEqual({
      outcome: "CLOSED",
      url: null,
    });
    expect(await join(two.person.user, openEarly.id)).toEqual({
      outcome: "ALLOWED",
      url: MEETING,
    });
    expect(await join(two.person.user, openLate.id)).toEqual({
      outcome: "ALLOWED",
      url: MEETING,
    });
    expect((await join(one.person.user, cancelled.id)).outcome).toBe(
      "LESSON_INACTIVE",
    );
    expect((await join(one.person.user, completed.id)).outcome).toBe(
      "LESSON_INACTIVE",
    );
  });
});

describe("AT-004 (phần M03) cô lập workspace", () => {
  it("giáo viên B nhận 404 với buổi/điểm danh/học viên của A; học viên lớp khác không vào được", async () => {
    const a = await provision("m03at-isoa");
    const b = await provision("m03at-isob");
    const own = await classWithStudent(a, "isoa");
    const other = await classWithStudent(a, "isoother");
    const lesson = await m03Lesson(owner, {
      workspaceId: a.workspaceId,
      classId: own.klass.id,
      teacherId: a.userId,
      startsAt: new Date(Date.now() + 5 * MIN),
      meetingUrl: MEETING,
    });

    await expect(getLesson(teacherActor(b), lesson.id)).rejects.toMatchObject({
      status: 404,
    });
    await expect(
      getLessonAttendance(teacherActor(b), lesson.id),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      getStudent(teacherActor(b), own.person.student.id),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      changeMembership(teacherActor(b), own.member.id, "WITHDRAW", {
        expectedVersion: 0,
        effectiveDate: today(),
        reason: "Thử chéo workspace",
        confirmed: true,
      }),
    ).rejects.toMatchObject({ status: 404 });

    // Học viên lớp khác (cùng workspace) không biết buổi tồn tại, không có link.
    expect(
      await joinLesson(studentActor(other.person.user), lesson.id),
    ).toEqual({ outcome: "NOT_FOUND", url: null });
    expect(
      await owner.lessonJoinEvent.count({ where: { lessonId: lesson.id } }),
    ).toBe(0);
  });
});

describe("AT-005 (phần M03) khóa workspace", () => {
  it("giữ lịch, chặn vào lớp và lệnh ghi, dừng nhắc lịch", async () => {
    const t = await provision("m03at-lock");
    const { klass, person, member } = await classWithStudent(t, "lock");
    const lesson = await m03Lesson(owner, {
      workspaceId: t.workspaceId,
      classId: klass.id,
      teacherId: t.userId,
      startsAt: new Date(Date.now() + 5 * MIN),
      meetingUrl: MEETING,
    });
    // Buổi tương lai xa (năm 2032) để sweeper nhắc 15 phút có mốc riêng.
    const sweepAt = new Date(`2032-0${(seq % 8) + 1}-11T03:00:00.000Z`);
    const remind = await m03Lesson(owner, {
      workspaceId: t.workspaceId,
      classId: klass.id,
      teacherId: t.userId,
      startsAt: new Date(sweepAt.getTime() + 14 * MIN),
      meetingUrl: MEETING,
    });
    const setStatus = (status: "ACTIVE" | "LOCKED") =>
      owner.workspace.update({
        where: { id: t.workspaceId },
        data: { status },
      });

    await setStatus("LOCKED");
    try {
      // Lịch giữ nguyên.
      expect(
        (await owner.lesson.findUniqueOrThrow({ where: { id: lesson.id } }))
          .status,
      ).toBe("SCHEDULED");
      // Vào lớp bị chặn, không lộ link.
      expect(await joinLesson(studentActor(person.user), lesson.id)).toEqual({
        outcome: "WORKSPACE_INACTIVE",
        url: null,
      });
      // Lệnh ghi M03 bị chặn.
      await expect(
        createLesson(teacherActor(t), klass.id, {
          kind: "EXTRA",
          localDate: instantToLocal(
            new Date(Date.now() + 3 * DAY),
            "Asia/Ho_Chi_Minh",
          ).date,
          startLocal: "08:00",
          durationMin: 60,
        }),
      ).rejects.toMatchObject({ code: "WORKSPACE_LOCKED" });
      await expect(
        saveLessonAttendance(teacherActor(t), lesson.id, {
          expectedAttendanceVersion: 0,
          entries: [{ membershipId: member.id, status: "PRESENT" }],
        }),
      ).rejects.toMatchObject({ code: "WORKSPACE_LOCKED" });
      await expect(
        changeMembership(teacherActor(t), member.id, "WITHDRAW", {
          expectedVersion: 0,
          effectiveDate: today(),
          reason: "Khi khóa",
          confirmed: true,
        }),
      ).rejects.toMatchObject({ code: "WORKSPACE_LOCKED" });
      // Sweeper bỏ qua workspace bị khóa.
      await runM03ReminderSweep(sweepAt);
      expect(
        await owner.reminderDispatch.count({ where: { lessonId: remind.id } }),
      ).toBe(0);
    } finally {
      await setStatus("ACTIVE");
    }

    // Mở khóa: cùng mốc thì nhắc được — chứng tỏ lần trước bị chặn do khóa.
    await runM03ReminderSweep(sweepAt);
    expect(
      await owner.reminderDispatch.count({ where: { lessonId: remind.id } }),
    ).toBe(1);
    // Khóa lại trước lúc phát: thông báo đã xếp hàng cũng không gửi.
    const event = await owner.outboxEvent.findFirstOrThrow({
      where: {
        type: M03_EVENTS.lessonReminder,
        payload: { path: ["lessonId"], equals: remind.id },
      },
    });
    await setStatus("LOCKED");
    try {
      expect(await m03NotificationsForOutbox(event)).toBe(0);
    } finally {
      await setStatus("ACTIVE");
    }
  });
});

describe("AT-018 nhắc giáo viên điểm danh 30 phút / 24 giờ", () => {
  it("nhắc một lần buổi chưa lưu điểm danh, mở thẳng tab điểm danh của buổi", async () => {
    const t = await provision("m03at-due");
    const other = await provision("m03at-due2");
    const { klass } = await classWithStudent(t, "due");
    const otherClass = await classWithStudent(other, "due2");
    const now = Date.now();
    const base = {
      workspaceId: t.workspaceId,
      classId: klass.id,
      teacherId: t.userId,
      minutes: 15,
    };
    const due30 = await m03Lesson(owner, {
      ...base,
      startsAt: new Date(now - 32 * MIN),
    });
    const due24h = await m03Lesson(owner, {
      ...base,
      startsAt: new Date(now - 24 * 60 * MIN - 3 * MIN),
    });
    // Đã lưu điểm danh (workspace khác để không trùng giờ): không nhắc.
    const recorded = await m03Lesson(owner, {
      workspaceId: other.workspaceId,
      classId: otherClass.klass.id,
      teacherId: other.userId,
      startsAt: new Date(now - 33 * MIN),
      minutes: 15,
      status: "COMPLETED",
    });
    await owner.lesson.update({
      where: { id: recorded.id },
      data: { attendanceVersion: 1 },
    });
    // Buổi hủy: không nhắc.
    const cancelled = await m03Lesson(owner, {
      ...base,
      startsAt: new Date(now - 34 * MIN),
      status: "CANCELLED",
    });
    // Mới bắt đầu 20 phút: chưa tới mốc.
    const tooSoon = await m03Lesson(owner, {
      ...base,
      startsAt: new Date(now - 10 * MIN),
    });

    await runM03ReminderSweep();
    const rows = await owner.reminderDispatch.findMany({
      where: {
        lessonId: {
          in: [due30.id, due24h.id, recorded.id, cancelled.id, tooSoon.id],
        },
      },
    });
    expect(
      rows.map((row) => [row.lessonId, row.kind, row.userId]).sort(),
    ).toEqual(
      [
        [due30.id, "TEACHER_ATTENDANCE_30M", t.userId],
        [due24h.id, "TEACHER_ATTENDANCE_24H", t.userId],
      ].sort(),
    );

    // Chạy lại: không nhắc trùng.
    await runM03ReminderSweep();
    expect(
      await owner.reminderDispatch.count({
        where: { lessonId: { in: [due30.id, due24h.id] } },
      }),
    ).toBe(2);

    const eventOf = (lessonId: string) =>
      owner.outboxEvent.findFirstOrThrow({
        where: {
          type: M03_EVENTS.lessonReminder,
          payload: { path: ["lessonId"], equals: lessonId },
        },
      });
    const event30 = await eventOf(due30.id);
    expect(await m03NotificationsForOutbox(event30)).toBe(1);
    const note = await owner.notification.findFirstOrThrow({
      where: { outboxEventId: event30.id },
    });
    expect(note).toMatchObject({
      userId: t.userId,
      kind: "attendance_due",
      category: "ATTENDANCE",
      targetType: "LessonAttendance",
      targetId: due30.id,
    });
    expect(
      (await readNotifications(teacherActor(t), { id: note.id })).href,
    ).toBe(
      // Một lối vào điểm danh (ADR 0013, luồng chuẩn): tab Điểm danh của lớp.
      `/giaovien/lop-hoc/${due30.classId}?tab=diem-danh&buoi=${due30.id}`,
    );

    // Giáo viên lưu điểm danh trước lúc phát: nhắc 24 giờ không còn gửi.
    const event24 = await eventOf(due24h.id);
    await owner.lesson.update({
      where: { id: due24h.id },
      data: { attendanceVersion: 1 },
    });
    expect(await m03NotificationsForOutbox(event24)).toBe(0);
  });
});

describe("AT-017/ATTENDANCE-050 thống kê và cảnh báo chuyên cần", () => {
  it("7/9 buổi có mặt = 77,78%", () => {
    const marks = [
      ...Array<"PRESENT">(6).fill("PRESENT"),
      "LATE" as const,
      "EXCUSED_ABSENCE" as const,
      "UNEXCUSED_ABSENCE" as const,
    ];
    expect(attendanceRate(marks)).toBe(77.78);
  });

  it("job hằng ngày cảnh báo giáo viên một lần khi học viên vừa vượt ngưỡng", async () => {
    const t = await provision("m03at-warn");
    const { klass, member, person } = await classWithStudent(t, "warn");
    const older = await m03Student(owner, {
      workspaceId: t.workspaceId,
      suffix,
      name: "warnold",
      code: `HV${tag()}`,
    });
    const olderMember = await m03Membership(owner, {
      workspaceId: t.workspaceId,
      classId: klass.id,
      studentId: older.student.id,
      joinedAt: JOINED,
    });
    // Ba buổi đã qua, cả hai học viên vắng không phép liên tiếp (ngưỡng 3).
    for (const daysAgo of [5, 4, 3]) {
      const lesson = await m03Lesson(owner, {
        workspaceId: t.workspaceId,
        classId: klass.id,
        teacherId: t.userId,
        startsAt: new Date(Date.now() - daysAgo * DAY),
      });
      await saveLessonAttendance(teacherActor(t), lesson.id, {
        expectedAttendanceVersion: 0,
        entries: [member.id, olderMember.id].map((membershipId) => ({
          membershipId,
          status: "UNEXCUSED_ABSENCE" as const,
        })),
      });
    }
    // Học viên thứ hai đã vượt ngưỡng từ trước (kết quả lưu > 24 giờ): không
    // phải lần chuyển sang cảnh báo nên không báo lại.
    await owner.$transaction([
      owner.$executeRaw`SET LOCAL session_replication_role = replica`,
      owner.attendance.updateMany({
        where: { roster: { membershipId: olderMember.id } },
        data: {
          recordedAt: new Date(Date.now() - 3 * DAY),
          firstRecordedAt: new Date(Date.now() - 3 * DAY),
        },
      }),
    ]);

    const outboxOf = (membershipId: string) =>
      owner.outboxEvent.findMany({
        where: {
          type: M03_EVENTS.attendanceWarning,
          payload: { path: ["membershipId"], equals: membershipId },
        },
      });
    const first = await runM03DailyJobs();
    expect(first.attendanceWarnings).toBeGreaterThanOrEqual(1);
    const [event] = await outboxOf(member.id);
    expect(event).toBeDefined();
    expect(await outboxOf(olderMember.id)).toHaveLength(0);
    expect(await m03NotificationsForOutbox(event!)).toBe(1);
    const note = await owner.notification.findFirstOrThrow({
      where: { outboxEventId: event!.id },
    });
    // Chỉ giáo viên nhận; học viên không được báo, membership không đổi.
    expect(note).toMatchObject({
      userId: t.userId,
      kind: "attendance_warning",
      targetType: "Membership",
      targetId: member.id,
    });
    expect(
      await owner.notification.count({
        where: { userId: person.user.id, kind: "attendance_warning" },
      }),
    ).toBe(0);
    expect(
      (await owner.membership.findUniqueOrThrow({ where: { id: member.id } }))
        .status,
    ).toBe("ACTIVE");

    // Chạy lại trong ngày: không ghi trùng.
    await runM03DailyJobs();
    expect(await outboxOf(member.id)).toHaveLength(1);
  });

  it("dọn nháp điểm danh của buổi hủy quá 30 ngày, giữ nháp mới hơn", async () => {
    const t = await provision("m03at-draft");
    const { klass } = await classWithStudent(t, "draft");
    const lesson = (daysAgo: number) =>
      m03Lesson(owner, {
        workspaceId: t.workspaceId,
        classId: klass.id,
        teacherId: t.userId,
        startsAt: new Date(Date.now() - daysAgo * DAY),
        status: "CANCELLED",
      });
    const old = await lesson(40);
    const recent = await lesson(10);
    for (const row of [old, recent])
      await owner.attendanceDraft.create({
        data: {
          workspaceId: t.workspaceId,
          lessonId: row.id,
          payload: {},
          basedOnVersion: 0,
          updatedById: t.userId,
        },
      });
    const result = await runM03DailyJobs();
    expect(result.draftsDeleted).toBeGreaterThanOrEqual(1);
    const left = await owner.attendanceDraft.findMany({
      where: { workspaceId: t.workspaceId },
      select: { lessonId: true },
    });
    expect(left.map((row) => row.lessonId)).toEqual([recent.id]);
  });
});

describe("race 15.2 còn thiếu", () => {
  it("mục 3: quay lại học và phát lời mời tranh chỗ cuối — chỉ một bên giữ chỗ", async () => {
    const t = await provision("m03at-seat");
    const { klass, member } = await classWithStudent(t, "seat1", {
      capacity: 2,
    });
    const second = await m03Student(owner, {
      workspaceId: t.workspaceId,
      suffix,
      name: "seat2",
      code: `HV${tag()}`,
    });
    await m03Membership(owner, {
      workspaceId: t.workspaceId,
      classId: klass.id,
      studentId: second.student.id,
      joinedAt: JOINED,
    });
    // Tạm nghỉ trả chỗ: còn đúng một chỗ trống.
    const paused = await changeMembership(teacherActor(t), member.id, "PAUSE", {
      expectedVersion: 0,
      effectiveDate: today(),
      keepSeat: false,
      reason: "Nghỉ để thử race",
    });
    const [back, invite] = await Promise.allSettled([
      changeMembership(teacherActor(t), member.id, "RETURN", {
        expectedVersion: paused.version,
        reason: "Quay lại",
      }),
      issueClassInvitations(teacherActor(t), klass.id, {
        recipients: [{ email: ids.email("seat-invite") }],
      }),
    ]);
    const returned = back.status === "fulfilled";
    if (!returned)
      expect((back.reason as { code?: string }).code).toBe("CLASS_FULL");
    // Lời mời thua: cả lệnh bị từ chối CLASS_FULL (hoặc dòng có outcome khác ISSUED).
    if (invite.status === "rejected")
      expect((invite.reason as { code?: string }).code).toBe("CLASS_FULL");
    const outcome =
      invite.status === "fulfilled" ? invite.value.results[0]!.outcome : null;
    // Đúng một bên được chỗ cuối.
    expect([returned, outcome === "ISSUED"].filter(Boolean)).toHaveLength(1);
    const status = (
      await owner.membership.findUniqueOrThrow({ where: { id: member.id } })
    ).status;
    expect(status).toBe(returned ? "ACTIVE" : "PAUSED");
  });

  it("mục 8: hoàn thành lớp đồng thời công bố buổi — không còn buổi tương lai SCHEDULED", async () => {
    const t = await provision("m03at-done");
    const { klass } = await classWithStudent(t, "done");
    const draft = await m03Lesson(owner, {
      workspaceId: t.workspaceId,
      classId: klass.id,
      teacherId: t.userId,
      startsAt: new Date(Date.now() + 2 * DAY),
      status: "DRAFT",
    });
    // Lớp fixture tạo thẳng bằng owner: bù bộ đếm lớp để M02 trừ khi hoàn thành.
    await owner.workspaceUsage.update({
      where: { workspaceId: t.workspaceId },
      data: { classCount: { increment: 1 } },
    });
    const fresh = await owner.classroom.findUniqueOrThrow({
      where: { id: klass.id },
    });
    const [done, published] = await Promise.allSettled([
      completeClass(teacherActor(t), klass.id, {
        completionMode: "RESULTS_ONLY",
        confirm: true,
        expectedVersion: fresh.version,
      }),
      publishLesson(teacherActor(t), draft.id, {
        expectedVersion: draft.version,
      }),
    ]);
    expect(done.status, String((done as { reason?: unknown }).reason)).toBe(
      "fulfilled",
    );
    const classroom = await owner.classroom.findUniqueOrThrow({
      where: { id: klass.id },
    });
    expect(classroom.status).toBe("COMPLETED");
    const live = await owner.lesson.count({
      where: {
        classId: klass.id,
        status: "SCHEDULED",
        startsAt: { gt: new Date() },
      },
    });
    expect(live).toBe(0);
    // Nếu công bố thắng trước thì buổi bị hủy theo lớp; nếu thua thì bị từ chối.
    if (published.status === "fulfilled")
      expect(
        (await owner.lesson.findUniqueOrThrow({ where: { id: draft.id } }))
          .status,
      ).toBe("CANCELLED");
  });
});

describe("AT-014 giữ chỗ khi tạm nghỉ, thôi học", () => {
  it("tạm nghỉ giữ chỗ vẫn chiếm sĩ số; thôi học trả chỗ, mất quyền vào lớp/báo vắng, giữ lịch sử", async () => {
    const t = await provision("m03at-keep");
    const { klass, member, person } = await classWithStudent(t, "keep1", {
      capacity: 2,
    });
    const other = await m03Student(owner, {
      workspaceId: t.workspaceId,
      suffix,
      name: "keep2",
      code: `HV${tag()}`,
    });
    const otherMember = await m03Membership(owner, {
      workspaceId: t.workspaceId,
      classId: klass.id,
      studentId: other.student.id,
      joinedAt: JOINED,
    });
    const lesson = await m03Lesson(owner, {
      workspaceId: t.workspaceId,
      classId: klass.id,
      teacherId: t.userId,
      startsAt: new Date(Date.now() + 5 * MIN),
      meetingUrl: MEETING,
    });
    const invite = (who: string) =>
      issueClassInvitations(teacherActor(t), klass.id, {
        recipients: [{ email: ids.email(who) }],
      }).then(
        (r) => r.results[0]!.outcome,
        (error: { code?: string }) => error.code,
      );

    // Tạm nghỉ giữ chỗ: lớp vẫn đầy.
    await changeMembership(teacherActor(t), otherMember.id, "PAUSE", {
      expectedVersion: 0,
      effectiveDate: today(),
      keepSeat: true,
      reason: "Nghỉ giữ chỗ",
    });
    expect(await invite("keep-full")).not.toBe("ISSUED");

    // Thôi học: trả chỗ, lời mời mới được phát.
    const withdrawn = await changeMembership(
      teacherActor(t),
      member.id,
      "WITHDRAW",
      {
        expectedVersion: 0,
        effectiveDate: today(),
        reason: "Chuyển trường",
        confirmed: true,
      },
    );
    expect(withdrawn.status).toBe("WITHDRAWN");
    expect(await invite("keep-free")).toBe("ISSUED");
    const join = await joinLesson(studentActor(person.user), lesson.id);
    expect(join.url).toBeNull();
    expect(join.outcome).not.toBe("ALLOWED");
    await expect(
      submitAbsences(studentActor(person.user), {
        membershipId: member.id,
        lessonIds: [lesson.id],
        reason: "Sau khi thôi học",
      }),
    ).rejects.toBeDefined();
    // Lịch sử membership được giữ (không xóa, thêm một mốc WITHDRAWN).
    const history = await owner.membershipChange.findMany({
      where: { membershipId: member.id },
      orderBy: { effectiveAt: "asc" },
    });
    expect(history.map((row) => row.toStatus)).toEqual(["ACTIVE", "WITHDRAWN"]);
  });
});

describe("AT-015 cảnh báo khoảng cách và trùng giờ khi xem trước", () => {
  it("cách < 15 phút chỉ cảnh báo, tiếp giáp được, chồng giờ là xung đột", async () => {
    const t = await provision("m03at-gap");
    const { klass } = await classWithStudent(t, "gap");
    const other = await m03Class(owner, {
      workspaceId: t.workspaceId,
      teacherId: t.userId,
      tag: tag(),
    });
    const day = instantToLocal(new Date(Date.now() + 20 * DAY), TZ_VN).date;
    // Buổi lớp khác 08:00–09:30 giờ Việt Nam ngày `day`.
    await m03Lesson(owner, {
      workspaceId: t.workspaceId,
      classId: other.id,
      teacherId: t.userId,
      startsAt: new Date(`${day}T01:00:00.000Z`),
    });
    const weekday = instantToLocal(
      new Date(`${day}T01:00:00.000Z`),
      TZ_VN,
    ).weekday;
    const flagsAt = async (startLocal: string) => {
      const preview = await previewSchedule(teacherActor(t), klass.id, {
        localStartDate: day,
        rule: {
          schemaVersion: 1,
          intervalWeeks: 1,
          slots: [{ weekday, startLocal, durationMin: 60 }],
          end: { count: 1 },
          skipHolidays: false,
          exclusions: [],
          dstChoices: {},
        },
      });
      return preview.rows[0]!.flags;
    };
    expect(await flagsAt("09:40")).toContain("GAP_WARNING");
    expect(await flagsAt("09:40")).not.toContain("CONFLICT");
    expect(await flagsAt("09:30")).not.toContain("CONFLICT");
    expect(await flagsAt("09:00")).toContain("CONFLICT");
  });
});

describe("AT-017/AT-018 báo vắng, roster và sửa điểm danh", () => {
  it("duyệt báo vắng không tạo điểm danh; đã báo vắng vẫn ghi được PRESENT; tạm nghỉ giữa kỳ bị loại; sửa ngoài 7 ngày cần xác nhận", async () => {
    const t = await provision("m03at-abs");
    const { klass, member, person } = await classWithStudent(t, "abs");
    const paused = await m03Student(owner, {
      workspaceId: t.workspaceId,
      suffix,
      name: "abspaused",
      code: `HV${tag()}`,
    });
    const pausedMember = await m03Membership(owner, {
      workspaceId: t.workspaceId,
      classId: klass.id,
      studentId: paused.student.id,
      joinedAt: JOINED,
      history: [{ toStatus: "PAUSED", at: new Date(Date.now() - 2 * DAY) }],
    });
    const lesson = await m03Lesson(owner, {
      workspaceId: t.workspaceId,
      classId: klass.id,
      teacherId: t.userId,
      startsAt: new Date(Date.now() + 3 * DAY),
    });
    const [absence] = await submitAbsences(studentActor(person.user), {
      membershipId: member.id,
      lessonIds: [lesson.id],
      reason: "Đi khám bệnh",
    });
    await reviewAbsence(teacherActor(t), absence!.id, {
      expectedVersion: absence!.version,
      decision: "APPROVED",
    });
    expect(
      await owner.attendance.count({ where: { workspaceId: t.workspaceId } }),
    ).toBe(0);

    // Buổi đã diễn ra (dời mốc trực tiếp trong test).
    const past = new Date(Date.now() - DAY);
    await owner.lesson.update({
      where: { id: lesson.id },
      data: { startsAt: past, endsAt: new Date(past.getTime() + 90 * MIN) },
    });
    const sheet = await getLessonAttendance(teacherActor(t), lesson.id);
    const row = (id: string) =>
      sheet.roster.find((item) => item.membershipId === id);
    // Học viên tạm nghỉ từ trước buổi học: ngoài roster đủ điều kiện.
    expect(row(pausedMember.id)?.eligible).toBe(false);
    expect(row(member.id)?.suggestedStatus).toBe("EXCUSED_ABSENCE");
    // Đã báo vắng nhưng vẫn đi học: giáo viên ghi PRESENT.
    await saveLessonAttendance(teacherActor(t), lesson.id, {
      expectedAttendanceVersion: 0,
      entries: [{ membershipId: member.id, status: "PRESENT" }],
    });
    const saved = await owner.attendance.findFirstOrThrow({
      where: { roster: { lessonId: lesson.id, membershipId: member.id } },
    });
    expect(saved.status).toBe("PRESENT");
    expect(
      await owner.attendance.count({
        where: { roster: { membershipId: pausedMember.id } },
      }),
    ).toBe(0);

    // Lần ghi đầu đã quá 7 ngày: có lý do vẫn phải xác nhận điều chỉnh lịch sử.
    const old = new Date(Date.now() - 8 * DAY);
    await owner.$transaction([
      owner.$executeRaw`SET LOCAL session_replication_role = replica`,
      owner.attendance.update({
        where: { id: saved.id },
        data: { recordedAt: old, firstRecordedAt: old },
      }),
    ]);
    const late = {
      expectedAttendanceVersion: 1,
      entries: [
        { membershipId: member.id, status: "LATE" as const, lateMinutes: 10 },
      ],
      reason: "Ghi nhầm, học viên đến muộn",
    };
    await expect(
      saveLessonAttendance(teacherActor(t), lesson.id, late),
    ).rejects.toMatchObject({ code: "CORRECTION_REASON_REQUIRED" });
    await saveLessonAttendance(teacherActor(t), lesson.id, {
      ...late,
      historicalAdjustment: true,
    });
    const revisions = await owner.attendanceRevision.findMany({
      where: { attendanceId: saved.id },
      orderBy: { version: "asc" },
    });
    expect(revisions.map((r) => r.kind)).toEqual([
      "CREATED",
      "HISTORY_ADJUSTED",
    ]);
  });

  it("hủy buổi hủy luôn báo vắng; khôi phục buổi không hồi sinh báo vắng", async () => {
    const t = await provision("m03at-revive");
    const { klass, member, person } = await classWithStudent(t, "revive");
    const lesson = await m03Lesson(owner, {
      workspaceId: t.workspaceId,
      classId: klass.id,
      teacherId: t.userId,
      startsAt: new Date(Date.now() + 4 * DAY),
    });
    await submitAbsences(studentActor(person.user), {
      membershipId: member.id,
      lessonIds: [lesson.id],
      reason: "Về quê",
    });
    const cancelled = await cancelLesson(teacherActor(t), lesson.id, {
      expectedVersion: lesson.version,
      reason: "Giáo viên ốm",
    });
    const statusOf = async () =>
      (await listMyAbsences(studentActor(person.user), member.id)).find(
        (row) => row.lessonId === lesson.id,
      )?.status;
    expect(await statusOf()).toBe("CANCELLED");
    await restoreLesson(teacherActor(t), lesson.id, {
      expectedVersion: cancelled.version,
    });
    expect(
      (await owner.lesson.findUniqueOrThrow({ where: { id: lesson.id } }))
        .status,
    ).toBe("SCHEDULED");
    expect(await statusOf()).toBe("CANCELLED");
  });
});
