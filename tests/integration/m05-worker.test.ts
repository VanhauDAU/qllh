import { randomUUID } from "node:crypto";
import { text as readStream } from "node:stream/consumers";
import { DeleteObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import type { Prisma } from "@qllh/database";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { M05_EVENTS, PROGRAM_PUBLICATION_LIMITS } from "@qllh/domain";
import {
  assignmentTodos,
  bucket,
  storage,
  serveMemberAssignmentFile,
  cancelLesson,
  changeAssignmentDue,
  trashAssignment,
  previewLessonCancellation,
  restoreLesson,
  unscheduleAssignment,
  changeMembership,
  cleanupM05Workspace,
  completeClass,
  completionPreview,
  createAssignment,
  deleteDraftLesson,
  getAssignmentEditor,
  listNotifications,
  lockUser,
  releaseAccountLock,
  m05CleanupForOutbox,
  m05NotificationsForOutbox,
  provisionTeacher,
  publishAssignment,
  purgeMarkedObjects,
  readNotifications,
  reopenClass,
  reviseAssignment,
  runM05ReminderSweep,
  runM05ScheduledPublish,
  saveAssignmentDraft,
  scheduleAssignment,
  SUBMISSION_GROUP_MS,
  withdrawAssignment,
} from "@qllh/services";
import {
  submitStudentAssignment,
  writeStudentDraft,
} from "../../backend/services/src/m05/submissions/student";
import {
  cancelSubmissionAgain,
  requestSubmissionAgain,
} from "../../backend/services/src/m05/submissions/teacher";
import * as m05Context from "../../backend/services/src/m05/shared/context";
import * as reminderDelivery from "../../backend/services/src/m05/worker/notify";
import * as workerContext from "../../backend/services/src/m05/worker/common";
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
import {
  m05Asset,
  m05Assignment,
  m05Attempt,
  m05Grade,
  m05Resubmit,
  setAssignmentStatus,
} from "../support/m05-fixtures";

/* M05-05/06: thông báo, nhắc hạn, vòng đời lớp, dọn dẹp qua service và RLS thật. */
const suffix = randomUUID().slice(0, 8);
const ids = fixtureIds(suffix);
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const later = (ms: number) => new Date(Date.now() + ms);
let seq = 0;
let teacher: { userId: string; workspaceId: string };
let classId: string;

type Student = Awaited<ReturnType<typeof makeStudent>>;
const actor = () => ({
  id: teacher.userId,
  role: "TEACHER" as const,
  requestId: ids.requestId,
});

async function makeStudent(
  history?: Parameters<typeof m03Membership>[1]["history"],
) {
  const n = ++seq;
  const { user, student } = await m03Student(owner, {
    workspaceId: teacher.workspaceId,
    suffix,
    name: `hv${n}`,
    code: `HV9${String(n).padStart(3, "0")}`,
  });
  const membership = await m03Membership(owner, {
    workspaceId: teacher.workspaceId,
    classId,
    studentId: student.id,
    joinedAt: new Date(Date.now() - 2 * DAY),
    history,
  });
  return {
    actor: {
      id: user.id,
      role: "STUDENT" as const,
      email: user.email,
      requestId: ids.requestId,
    },
    membershipId: membership.id,
  };
}

async function schedule(id: string, publishAt: Date) {
  const editor = await getAssignmentEditor(actor(), id);
  return scheduleAssignment(actor(), id, {
    expectedVersion: editor.version,
    draftToken: editor.draftToken,
    releaseId: editor.release?.id ?? null,
    publishAt,
  });
}

async function waitForDeparture(date: Date) {
  await new Promise((resolve) =>
    setTimeout(resolve, Math.max(0, date.getTime() - Date.now()) + 35),
  );
}

const fixture = (
  students: Student[],
  input: Partial<Parameters<typeof m05Assignment>[1]> = {},
) =>
  m05Assignment(owner, {
    workspaceId: teacher.workspaceId,
    teacherId: teacher.userId,
    classId,
    membershipIds: students.map((student) => student.membershipId),
    ...input,
  });

/** Bài nháp qua service, đủ điều kiện công bố. */
async function draft(
  patch: Partial<Parameters<typeof saveAssignmentDraft>[2] & object> = {},
) {
  const { id } = await createAssignment(actor(), { classId });
  const { version } = await saveAssignmentDraft(actor(), id, {
    expectedVersion: 0,
    title: "Viết đoạn văn",
    body: "Viết 100 chữ.",
    links: [],
    attachments: [],
    gradeMode: "NUMERIC",
    maxScore: 10,
    kind: "WRITING",
    scope: "CLASS",
    membershipIds: [],
    lessonId: null,
    allowedForms: ["TEXT"],
    dueAt: null,
    allowLate: false,
    notifyOnPublish: true,
    ...patch,
  });
  return { id, version };
}

const lastEvent = (type: string, key: string, value: string) =>
  owner.outboxEvent.findFirstOrThrow({
    where: {
      type,
      AND: [
        {
          payload: { path: ["workspaceId"], equals: teacher.workspaceId },
        },
        { payload: { path: [key], equals: value } },
      ],
    },
    orderBy: { occurredAt: "desc" },
  });

/** Phát sự kiện mới nhất của bài, hai lần: lần sau không được gửi thêm. */
async function dispatch(type: string, assignmentId: string) {
  const event = await lastEvent(type, "assignmentId", assignmentId);
  const sent = await m05NotificationsForOutbox(event);
  expect(await m05NotificationsForOutbox(event)).toBe(0);
  return sent;
}

/** Sự kiện chấm điểm do nhánh khác phát; chỉ kiểm phần người nhận. */
const fake = (type: string, payload: Record<string, unknown>) =>
  m05NotificationsForOutbox({
    id: `it-${randomUUID()}`,
    type,
    payload: { workspaceId: teacher.workspaceId, ...payload },
  });

const inbox = (userId: string) =>
  owner.notification.findMany({
    where: { userId, workspaceId: teacher.workspaceId },
    orderBy: { createdAt: "asc" },
  });
const kinds = async (userId: string) =>
  (await inbox(userId)).map((row) => row.kind);

async function rejects(work: Promise<unknown>) {
  try {
    await work;
  } catch (error) {
    return error as { code?: string; details?: Record<string, unknown> };
  }
  throw new Error("expected rejection");
}

async function setWorkspace(status: "ACTIVE" | "LOCKED") {
  await owner.workspace.update({
    where: { id: teacher.workspaceId },
    data: { status },
  });
}

/** Giữ giao dịch ghi mở tới khi thấy worker chờ khóa trong PostgreSQL. */
async function whileWorkerWaits<T>(
  prepare: (tx: Prisma.TransactionClient) => Promise<void>,
  run: () => Promise<T>,
  write: (tx: Prisma.TransactionClient) => Promise<void>,
) {
  let job: Promise<T> | undefined;
  await owner.$transaction(async (tx) => {
    await prepare(tx);
    const [{ pid }] = await tx.$queryRaw<[{ pid: number }]>`
      SELECT pg_backend_pid() AS pid`;
    job = run();
    void job.catch(() => {});
    await expect
      .poll(async () => {
        const [{ blocked }] = await owner.$queryRaw<[{ blocked: boolean }]>`
        SELECT EXISTS (
          SELECT 1 FROM pg_stat_activity
          WHERE datname = current_database() AND ${pid} = ANY(pg_blocking_pids(pid))
        ) AS blocked`;
        return blocked;
      })
      .toBe(true);
    await write(tx);
  });
  return job!;
}

beforeAll(async () => {
  teacher = await provisionTeacher(
    {
      id: await fixtureAdmin(suffix),
      role: "ADMIN",
      requestId: ids.requestId,
    },
    {
      name: "Giáo viên worker",
      email: ids.email("worker"),
      phoneE164: `+848${String(Date.now()).slice(-6)}05`,
      workspaceName: `Worker ${suffix}`,
      workspaceSlug: `worker-${suffix}`,
    },
  );
});
beforeEach(async () => {
  classId = (
    await m03Class(owner, {
      workspaceId: teacher.workspaceId,
      teacherId: teacher.userId,
      tag: `${suffix}${++seq}`,
    })
  ).id;
  // Lớp dựng thẳng vào bảng nên số đếm lớp phải đặt tay để kết thúc được.
  await owner.workspaceUsage.upsert({
    where: { workspaceId: teacher.workspaceId },
    create: { workspaceId: teacher.workspaceId, classCount: 1 },
    update: { classCount: 1 },
  });
  await owner.notification.deleteMany({
    where: { workspaceId: teacher.workspaceId },
  });
});
afterAll(() => cleanupFixtures(suffix));

describe("thông báo", () => {
  it("giao bài: chỉ người được giao còn học, một lần, đúng trang; tắt thì không gửi", async () => {
    const chosen = await makeStudent();
    const gone = await makeStudent();
    const other = await makeStudent();
    const row = await draft({
      scope: "INDIVIDUAL",
      membershipIds: [chosen.membershipId, gone.membershipId],
    });
    await publishAssignment(actor(), row.id, { expectedVersion: row.version });
    // Rời lớp sau khi giao, trước khi worker gửi.
    await owner.membership.update({
      where: { id: gone.membershipId },
      data: { status: "WITHDRAWN", endedAt: new Date() },
    });
    expect(await dispatch(M05_EVENTS.assignmentPublished, row.id)).toBe(1);
    expect(await inbox(gone.actor.id)).toEqual([]);
    expect(await inbox(other.actor.id)).toEqual([]);

    const { items } = await listNotifications(chosen.actor, {});
    expect(items).toMatchObject([
      { kind: "assignment_published", params: { count: null } },
    ]);
    expect(items[0]!.params.code).toMatch(/^BT/);
    expect(items[0]!.params.className).toBeTruthy();
    expect(
      (await readNotifications(chosen.actor, { id: items[0]!.id })).href,
    ).toBe(`/hocvien/bai-tap/${row.id}`);

    const quiet = await draft({ notifyOnPublish: false });
    await publishAssignment(actor(), quiet.id, {
      expectedVersion: quiet.version,
    });
    expect(await dispatch(M05_EVENTS.assignmentPublished, quiet.id)).toBe(0);
  });

  it("quay lại lớp nhận nhiều bài: một thông báo có số bài, mở tab Bài tập", async () => {
    const student = await makeStudent([
      { toStatus: "PAUSED", at: new Date(Date.now() - HOUR) },
    ]);
    await fixture([]);
    await fixture([]);
    const { version } = await owner.membership.findUniqueOrThrow({
      where: { id: student.membershipId },
    });
    await changeMembership(actor(), student.membershipId, "RETURN", {
      expectedVersion: version,
      reason: "Đi học lại",
    });
    const event = await lastEvent(
      M05_EVENTS.targetsAssigned,
      "membershipId",
      student.membershipId,
    );
    expect(await m05NotificationsForOutbox(event)).toBe(1);
    const { items } = await listNotifications(student.actor, {});
    expect(items).toMatchObject([
      { kind: "assignment_published", params: { count: 2, code: null } },
    ]);
    expect(
      (await readNotifications(student.actor, { id: items[0]!.id })).href,
    ).toBe(`/hocvien/lop-hoc/${student.membershipId}?tab=bai-tap`);
  });

  it("đổi hạn, đổi yêu cầu, thu hồi: đúng người; sửa lỗi nhỏ không báo", async () => {
    const waiting = await makeStudent();
    const done = await makeStudent();
    const { assignment, targets } = await fixture([waiting, done]);
    await m05Attempt(owner, { targetId: targets[1]!.id });

    let version = (
      await changeAssignmentDue(actor(), assignment.id, {
        expectedVersion: assignment.version,
        dueAt: later(5 * DAY),
      })
    ).version;
    expect(await dispatch(M05_EVENTS.dueChanged, assignment.id)).toBe(1);

    for (const changeKind of ["MINOR", "MAJOR"] as const) {
      const editor = await getAssignmentEditor(actor(), assignment.id);
      const saved = await saveAssignmentDraft(actor(), assignment.id, {
        expectedVersion: editor.version,
        draftToken: editor.draftToken,
        ...editor.content,
        title: `Đề sửa ${changeKind}`,
        attachments: [],
      });
      version = (
        await reviseAssignment(actor(), assignment.id, {
          expectedVersion: saved.version,
          draftToken: saved.draftToken,
          changeKind,
          changeNote: changeKind === "MAJOR" ? "Thêm phần 3" : "",
        })
      ).version;
      expect(await dispatch(M05_EVENTS.assignmentRevised, assignment.id)).toBe(
        changeKind === "MAJOR" ? 2 : 0,
      );
    }
    await withdrawAssignment(actor(), assignment.id, {
      expectedVersion: version,
      reason: "Giao nhầm",
    });
    expect(await dispatch(M05_EVENTS.assignmentWithdrawn, assignment.id)).toBe(
      1,
    );
    expect(await kinds(waiting.actor.id)).toEqual([
      "assignment_due_changed",
      "assignment_changed",
      "assignment_withdrawn",
    ]);
    expect(await kinds(done.actor.id)).toEqual(["assignment_changed"]);
  });

  it("học viên nộp bài: gộp theo bài 10 phút, chạy lại không tăng số", async () => {
    const student = await makeStudent();
    const second = await makeStudent();
    const { assignment, targets } = await fixture([student, second]);
    const { draft: opened } = await writeStudentDraft(
      student.actor,
      assignment.id,
      { action: "open", membershipId: student.membershipId },
    );
    const saved = await writeStudentDraft(student.actor, assignment.id, {
      action: "save",
      membershipId: student.membershipId,
      attemptId: opened!.attemptId,
      expectedVersion: opened!.version,
      text: "Bài làm",
      links: [],
    });
    await submitStudentAssignment(student.actor, assignment.id, {
      membershipId: student.membershipId,
      attemptId: opened!.attemptId,
      expectedVersion: saved.version,
    });
    const event = await lastEvent(
      M05_EVENTS.submissionSubmitted,
      "assignmentId",
      assignment.id,
    );
    expect(await m05NotificationsForOutbox(event)).toBe(1);
    await owner.notification.updateMany({
      where: { userId: teacher.userId },
      data: { readAt: new Date() },
    });
    // Bạn thứ hai nộp trong cùng khoảng: cập nhật thông báo cũ, báo chưa đọc.
    const { submittedAt } = await owner.submissionAttempt.findUniqueOrThrow({
      where: { id: opened!.attemptId },
    });
    const next = async (targetId: string, at: Date) => {
      const attempt = await m05Attempt(owner, { targetId, submittedAt: at });
      return () =>
        fake(M05_EVENTS.submissionSubmitted, {
          assignmentId: assignment.id,
          targetId,
          attemptId: attempt.id,
        });
    };
    const again = await next(targets[1]!.id, submittedAt!);
    expect([await again(), await again()]).toEqual([0, 0]);
    const rows = await inbox(teacher.userId);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      kind: "submission_received",
      readAt: null,
      params: { count: 2, code: assignment.code },
    });
    expect((await readNotifications(actor(), { id: rows[0]!.id })).href).toBe(
      `/giaovien/bai-tap/${assignment.id}?tab=bai-nop`,
    );
    // Khoảng 10 phút khác là thông báo mới.
    const separate = await next(
      targets[1]!.id,
      new Date(submittedAt!.getTime() + SUBMISSION_GROUP_MS),
    );
    expect([await separate(), await separate()]).toEqual([1, 0]);
  });

  it("nộp lại, kết quả, đề nghị xem lại: đúng người, không chứa điểm", async () => {
    const student = await makeStudent();
    const { assignment, targets } = await fixture([student]);
    const targetId = targets[0]!.id;
    const attempt = await m05Attempt(owner, { targetId });
    const request = await requestSubmissionAgain(actor(), targetId, {
      dueAt: later(DAY).toISOString(),
      reason: "Làm lại phần 2",
    });
    expect(await dispatch(M05_EVENTS.resubmitRequested, assignment.id)).toBe(1);
    await cancelSubmissionAgain(actor(), targetId, request);
    await owner.notification.deleteMany({
      where: { userId: student.actor.id },
    });
    // Đã hủy yêu cầu trước khi gửi thì thôi.
    expect(await dispatch(M05_EVENTS.resubmitRequested, assignment.id)).toBe(0);

    const base = { classId, assignmentId: assignment.id, targetId };
    await owner.membership.update({
      where: { id: student.membershipId },
      data: { status: "WITHDRAWN", endedAt: new Date() },
    });
    for (const type of [
      M05_EVENTS.gradeReturned,
      M05_EVENTS.gradeCorrected,
      M05_EVENTS.disputeResolved,
    ])
      expect(await fake(type, base)).toBe(1);
    expect(await kinds(student.actor.id)).toEqual([
      "grade_returned",
      "grade_corrected",
      "grade_dispute_resolved",
    ]);
    for (const row of await inbox(student.actor.id))
      expect(Object.keys(row.params as object).sort()).toEqual([
        "classId",
        "code",
      ]);

    expect(await fake(M05_EVENTS.disputeOpened, base)).toBe(1);
    const [opened] = await inbox(teacher.userId);
    expect(opened).toMatchObject({
      kind: "grade_dispute_opened",
      targetId: attempt.id,
    });
    expect((await readNotifications(actor(), { id: opened!.id })).href).toBe(
      `/giaovien/cham-bai/${attempt.id}`,
    );
  });

  it("workspace bị khóa: không gửi gì", async () => {
    const student = await makeStudent();
    const { assignment, targets } = await fixture([student]);
    await setWorkspace("LOCKED");
    try {
      expect(
        await fake(M05_EVENTS.gradeReturned, {
          classId,
          assignmentId: assignment.id,
          targetId: targets[0]!.id,
        }),
      ).toBe(0);
    } finally {
      await setWorkspace("ACTIVE");
    }
  });
});

describe("nhắc hạn", () => {
  it("24 giờ và 1 giờ theo hạn hiệu lực; không nhắc người đã nộp, tạm nghỉ, bị thu hồi", async () => {
    const day = await makeStudent();
    const hour = await makeStudent();
    const done = await makeStudent();
    const again = await makeStudent();
    const extended = await makeStudent();
    const revoked = await makeStudent();
    const paused = await makeStudent([
      { toStatus: "PAUSED", at: new Date(Date.now() - HOUR) },
    ]);
    const all = [day, hour, done, again, extended, revoked, paused];
    const { targets } = await fixture(all, { dueAt: later(DAY - 2 * MINUTE) });
    const set = (index: number, data: object) =>
      owner.assignmentTarget.update({
        where: { id: targets[index]!.id },
        data,
      });
    await set(1, { individualDueAt: later(HOUR - 2 * MINUTE) });
    await m05Attempt(owner, { targetId: targets[2]!.id });
    await m05Attempt(owner, { targetId: targets[3]!.id });
    await m05Resubmit(owner, {
      targetId: targets[3]!.id,
      teacherId: teacher.userId,
      dueAt: later(HOUR - 2 * MINUTE),
    });
    await set(4, { individualDueAt: later(3 * DAY) });
    await set(5, { revokedAt: new Date() });

    await runM05ReminderSweep("it:remind");
    await runM05ReminderSweep("it:remind-again");
    const got = await Promise.all(all.map((item) => kinds(item.actor.id)));
    expect(got).toEqual([
      ["assignment_due_24h"],
      ["assignment_due_1h"],
      [],
      ["assignment_due_1h"],
      [],
      [],
      [],
    ]);

    // Gia hạn cho người đã được nhắc: hạn mới có lượt nhắc riêng.
    await set(1, { individualDueAt: later(DAY - 3 * MINUTE) });
    await runM05ReminderSweep("it:remind-new-due");
    expect(await kinds(hour.actor.id)).toEqual([
      "assignment_due_1h",
      "assignment_due_24h",
    ]);
  });

  it("bài đã đóng và Admin tắt: không nhắc", async () => {
    const student = await makeStudent();
    const dueAt = later(HOUR - 2 * MINUTE);
    await fixture([student], { dueAt, status: "CLOSED" });
    await runM05ReminderSweep("it:closed");
    expect(await kinds(student.actor.id)).toEqual([]);

    await fixture([student], { dueAt });
    const key = "assignment.reminders_enabled";
    await owner.systemSettingOverride.deleteMany({ where: { key } });
    const off = await owner.systemSettingOverride.create({
      data: {
        key,
        scope: "SYSTEM",
        value: false,
        reason: "it",
        createdById: await fixtureAdmin(suffix),
      },
    });
    try {
      await runM05ReminderSweep("it:off");
      expect(await kinds(student.actor.id)).toEqual([]);
    } finally {
      await owner.systemSettingOverride.delete({ where: { id: off.id } });
    }
    await runM05ReminderSweep("it:on");
    expect(await kinds(student.actor.id)).toEqual(["assignment_due_1h"]);
  });

  it("một bài lỗi, hai bài còn lại được nhắc; sau 5 phút chỉ bù bài lỗi", async () => {
    const student = await makeStudent();
    let now = later(3 * DAY);
    const clock = vi
      .spyOn(m05Context, "dbNow")
      .mockImplementation(async () => now);
    const dueAt = new Date(now.getTime() + HOUR - 2 * MINUTE);
    const rows = [
      (await fixture([student], { dueAt })).assignment,
      (await fixture([student], { dueAt })).assignment,
      (await fixture([student], { dueAt })).assignment,
    ].sort((a, b) => a.id.localeCompare(b.id));
    const failedId = rows[0]!.id;
    const notified = async () =>
      (await inbox(student.actor.id)).map((n) => n.targetId).sort();
    const onFailure = vi.fn();
    const send = reminderDelivery.notifyM05;
    const error = Object.assign(
      new Error("Thông tin kiểm thử không được ghi log"),
      { code: "P2034" },
    );
    const delivery = vi.spyOn(reminderDelivery, "notifyM05");
    try {
      delivery.mockRejectedValue(error);
      await expect(
        runM05ReminderSweep("it:all-failed", onFailure),
      ).rejects.toThrow("M05_REMINDERS_ALL_FAILED");
      expect(onFailure).toHaveBeenCalledTimes(3);
      expect(await notified()).toEqual([]);
      onFailure.mockClear();

      delivery.mockImplementation((tx, input) =>
        input.targetId === failedId ? Promise.reject(error) : send(tx, input),
      );
      expect(await runM05ReminderSweep("it:partial", onFailure)).toEqual({
        assignments: 2,
        failed: 1,
        due24h: 0,
        due1h: 2,
      });
      expect(onFailure.mock.calls).toEqual([
        [{ assignmentId: failedId, errorCode: "P2034" }],
      ]);
      expect(await notified()).toEqual(
        rows
          .slice(1)
          .map((row) => row.id)
          .sort(),
      );

      delivery.mockRestore();
      now = new Date(now.getTime() + 5 * MINUTE);
      expect(await runM05ReminderSweep("it:retry")).toEqual({
        assignments: 3,
        failed: 0,
        due24h: 0,
        due1h: 1,
      });
      expect(await notified()).toEqual(rows.map((row) => row.id).sort());
    } finally {
      delivery.mockRestore();
      clock.mockRestore();
    }
  });

  it("đổi hạn giữa hai lượt nhắc dùng khóa trùng của hạn mới", async () => {
    const student = await makeStudent();
    const now = later(4 * DAY);
    const clock = vi.spyOn(m05Context, "dbNow").mockResolvedValue(now);
    try {
      const dueAt = new Date(now.getTime() + HOUR - 2 * MINUTE);
      const { assignment, targets } = await fixture([student], { dueAt });
      await runM05ReminderSweep("it:original-due");
      const newDue = new Date(dueAt.getTime() + 5 * MINUTE);
      await changeAssignmentDue(actor(), assignment.id, {
        expectedVersion: assignment.version,
        dueAt: newDue,
      });
      clock.mockResolvedValue(new Date(now.getTime() + 5 * MINUTE));
      expect((await runM05ReminderSweep("it:changed-due")).due1h).toBe(1);
      expect((await runM05ReminderSweep("it:changed-due-again")).due1h).toBe(0);
      expect(
        new Set((await inbox(student.actor.id)).map((n) => n.outboxEventId)),
      ).toEqual(
        new Set([
          `m05-reminder:${targets[0]!.id}:${dueAt.getTime()}`,
          `m05-reminder:${targets[0]!.id}:${newDue.getTime()}`,
        ]),
      );
    } finally {
      clock.mockRestore();
    }
  });

  it.each(["nộp bài", "đổi hạn", "thu hồi", "rời lớp"] as const)(
    "đọc lại sau khi học viên hoặc giáo viên %s trong lúc quét",
    async (operation) => {
      const student = await makeStudent();
      const now = later(5 * DAY);
      const clock = vi.spyOn(m05Context, "dbNow").mockResolvedValue(now);
      try {
        const { assignment, targets } = await fixture([student], {
          dueAt: new Date(now.getTime() + HOUR - 2 * MINUTE),
        });
        const targetId = targets[0]!.id;
        const draft = await m05Attempt(owner, { targetId, state: "DRAFT" });
        await whileWorkerWaits(
          async (tx) => {
            if (operation === "rời lớp") {
              await tx.$queryRaw`SELECT 1 FROM "Workspace"
              WHERE id = ${teacher.workspaceId} FOR UPDATE`;
            } else {
              await tx.$queryRaw`SELECT 1 FROM "Workspace"
              WHERE id = ${teacher.workspaceId} FOR KEY SHARE`;
              await tx.$queryRaw`SELECT 1 FROM "Assignment"
              WHERE id = ${assignment.id} FOR UPDATE`;
            }
          },
          () => runM05ReminderSweep("it:pending-reminder"),
          async (tx) => {
            switch (operation) {
              case "nộp bài":
                await tx.submissionAttempt.update({
                  where: { id: draft.id },
                  data: { state: "SUBMITTED", submittedAt: now },
                });
                await tx.submission.update({
                  where: { id: draft.submissionId },
                  data: { currentAttemptId: draft.id, draftAttemptId: null },
                });
                break;
              case "đổi hạn":
                await tx.assignment.update({
                  where: { id: assignment.id },
                  data: { dueAt: new Date(now.getTime() + 2 * HOUR) },
                });
                break;
              case "thu hồi":
                await tx.assignment.update({
                  where: { id: assignment.id },
                  data: {
                    status: "WITHDRAWN",
                    withdrawnAt: now,
                    withdrawReason: "Giao nhầm",
                  },
                });
                break;
              case "rời lớp":
                await tx.membership.update({
                  where: { id: student.membershipId },
                  data: { status: "WITHDRAWN", endedAt: now },
                });
                break;
            }
          },
        );
        expect(await kinds(student.actor.id)).toEqual([]);
      } finally {
        clock.mockRestore();
      }
    },
  );

  it("mở khóa không gửi lại mốc đã qua và vẫn nhắc mốc mới", async () => {
    const student = await makeStudent();
    const admin = {
      id: await fixtureAdmin(suffix),
      role: "ADMIN" as const,
      requestId: ids.requestId,
    };
    await owner.user.update({
      where: { id: teacher.userId },
      data: { status: "ACTIVE", emailVerified: true },
    });
    const lock = await lockUser(admin, {
      userId: teacher.userId,
      kind: "MANUAL",
      reason: "Kiểm tra nhắc hạn",
    });
    try {
      const old = (
        await fixture([student], { dueAt: later(HOUR - 2 * MINUTE) })
      ).assignment;
      expect((await runM05ReminderSweep("it:locked")).due1h).toBe(0);
      await releaseAccountLock(admin, {
        lockId: lock.lockId,
        reason: "Kết thúc kiểm tra",
      });
      const fresh = (await fixture([student], { dueAt: later(HOUR + MINUTE) }))
        .assignment;
      const clock = vi
        .spyOn(m05Context, "dbNow")
        .mockResolvedValue(later(2 * MINUTE));
      try {
        await runM05ReminderSweep("it:unlocked");
        const notified = (await inbox(student.actor.id)).map((n) => n.targetId);
        expect(notified).not.toContain(old.id);
        expect(notified).toEqual([fresh.id]);
      } finally {
        clock.mockRestore();
      }
    } finally {
      await setWorkspace("ACTIVE");
      await owner.accountLock.delete({ where: { id: lock.lockId } });
    }
  });

  it("quét hết hơn một trang ứng viên và không nhắc trùng", async () => {
    const student = await makeStudent();
    const now = later(6 * DAY);
    const dueAt = new Date(now.getTime() + HOUR - MINUTE);
    const generated = new Set<string>();
    for (let i = 0; i < 101; i += 1)
      generated.add((await fixture([student], { dueAt })).assignment.id);

    const clock = vi.spyOn(m05Context, "dbNow").mockResolvedValue(now);
    try {
      expect(await runM05ReminderSweep("it:pages")).toEqual({
        assignments: 101,
        failed: 0,
        due24h: 0,
        due1h: 101,
      });
      expect((await runM05ReminderSweep("it:pages-retry")).due1h).toBe(0);
      expect(
        new Set((await inbox(student.actor.id)).map((n) => n.targetId)),
      ).toEqual(generated);
    } finally {
      clock.mockRestore();
    }
  });
});

describe("hẹn giao bản đã chốt", () => {
  it("giao V1 và giữ V2 khi người soạn sửa bài sau lúc hẹn", async () => {
    await makeStudent();
    const row = await draft();
    const editor = await getAssignmentEditor(actor(), row.id);
    const publishAt = later(2_000);
    const receipt = await scheduleAssignment(actor(), row.id, {
      expectedVersion: editor.version,
      draftToken: editor.draftToken,
      releaseId: null,
      publishAt,
    });
    await saveAssignmentDraft(actor(), row.id, {
      expectedVersion: receipt.version,
      draftToken: editor.draftToken,
      title: "Đề đang sửa V2",
      body: "Viết 200 chữ.",
      links: [],
      attachments: [],
      gradeMode: "NUMERIC",
      maxScore: 20,
      kind: "MIXED",
      scope: "CLASS",
      membershipIds: [],
      lessonId: null,
      allowedForms: ["FILE"],
      dueAt: later(2 * DAY),
      allowLate: true,
      notifyOnPublish: false,
    });
    await new Promise((resolve) =>
      setTimeout(resolve, Math.max(0, publishAt.getTime() - Date.now()) + 50),
    );
    await runM05ScheduledPublish("it:sealed-publish");
    expect(
      await owner.assignment.findUniqueOrThrow({
        where: { id: row.id },
        include: { currentRevision: true, draftRevision: true },
      }),
    ).toMatchObject({
      status: "PUBLISHED",
      kind: "WRITING",
      allowedForms: ["TEXT"],
      dueAt: null,
      allowLate: false,
      notifyOnPublish: true,
      currentRevision: {
        title: "Viết đoạn văn",
        body: "Viết 100 chữ.",
        maxScore: expect.anything(),
      },
      draftRevision: { title: "Đề đang sửa V2", body: "Viết 200 chữ." },
    });
  });
  it("lỗi một lịch không chặn lịch sau; mỗi lần thử có giãn cách và dừng khi hết lượt", async () => {
    const fail = await draft();
    const good = await draft();
    const publishAt = later(2_500);
    const first = await schedule(fail.id, publishAt);
    await schedule(good.id, publishAt);
    await waitForDeparture(publishAt);
    const crash = async (_scope: unknown, id: string) => {
      if (id === first.releaseId)
        throw Object.assign(new Error("lỗi tạm thời"), { code: "P2034" });
    };
    const outcome = await runM05ScheduledPublish(ids.requestId, {
      beforeCommit: crash,
    });
    expect(outcome).toMatchObject({ retry: 1, published: 1 });
    const firstAttempt = await owner.assignmentRelease.findUniqueOrThrow({
      where: { id: first.releaseId },
    });
    expect(firstAttempt).toMatchObject({
      status: "PENDING",
      attemptCount: 1,
      lastErrorCode: "P2034",
    });
    expect(firstAttempt.nextAttemptAt.getTime()).toBeGreaterThan(Date.now());
    await runM05ScheduledPublish(ids.requestId, { beforeCommit: crash });
    for (
      let attempt = 2;
      attempt <= PROGRAM_PUBLICATION_LIMITS.releaseAttemptsMax;
      attempt++
    ) {
      await owner.assignmentRelease.update({
        where: { id: first.releaseId },
        data: { nextAttemptAt: new Date(0) },
      });
      await runM05ScheduledPublish(ids.requestId, { beforeCommit: crash });
    }
    expect(
      await owner.assignmentRelease.findUniqueOrThrow({
        where: { id: first.releaseId },
      }),
    ).toMatchObject({
      status: "FAILED",
      attemptCount: PROGRAM_PUBLICATION_LIMITS.releaseAttemptsMax,
      reasons: ["RETRY_EXHAUSTED"],
    });
    expect(await dispatch(M05_EVENTS.assignmentPublishFailed, fail.id)).toBe(1);
  });

  it("hủy buổi chốt đúng lịch gắn buổi; khôi phục không tự giao lại", async () => {
    const linked = await m03Lesson(owner, {
      workspaceId: teacher.workspaceId,
      classId,
      teacherId: teacher.userId,
      startsAt: later(DAY),
    });
    const row = await draft({ lessonId: linked.id });
    const first = await schedule(row.id, later(HOUR));
    const other = await draft({ lessonId: linked.id });
    await publishAssignment(actor(), other.id, {
      expectedVersion: other.version,
    });
    expect(await previewLessonCancellation(actor(), linked.id)).toMatchObject({
      pendingAssignments: 1,
    });
    const cancelled = await cancelLesson(actor(), linked.id, {
      expectedVersion: linked.version,
      expectedPendingAssignments: 1,
      reason: "Đổi lịch học",
    });
    expect(
      await owner.assignmentRelease.findUniqueOrThrow({
        where: { id: first.releaseId },
      }),
    ).toMatchObject({
      status: "CANCELLED",
      reasons: ["LINKED_LESSON_CANCELLED"],
    });
    expect(await dispatch(M05_EVENTS.assignmentPublishFailed, row.id)).toBe(1);
    await expect(schedule(row.id, later(HOUR))).rejects.toMatchObject({
      code: "ASSIGNMENT_NOT_PUBLISHABLE",
      details: { issues: ["LINKED_LESSON_CANCELLED"] },
    });
    await restoreLesson(actor(), linked.id, {
      expectedVersion: cancelled.version,
    });
    expect((await getAssignmentEditor(actor(), row.id)).stage).toBe("DRAFT");
    expect((await getAssignmentEditor(actor(), other.id)).stage).toBe("OPEN");
  });

  it("worker đua với hủy buổi: hoặc giao một lần, hoặc dừng hẹn và giữ nháp", async () => {
    const linked = await m03Lesson(owner, {
      workspaceId: teacher.workspaceId,
      classId,
      teacherId: teacher.userId,
      startsAt: later(3 * DAY),
    });
    await makeStudent();
    const row = await draft({ lessonId: linked.id });
    const publishAt = later(2_000);
    const receipt = await schedule(row.id, publishAt);
    await waitForDeparture(publishAt);
    await Promise.all([
      runM05ScheduledPublish(ids.requestId),
      cancelLesson(actor(), linked.id, {
        expectedVersion: linked.version,
        reason: "Hủy buổi thử",
      }),
    ]);
    const release = await owner.assignmentRelease.findUniqueOrThrow({
      where: { id: receipt.releaseId },
    });
    const after = await getAssignmentEditor(actor(), row.id);
    if (release.status === "PUBLISHED") {
      expect(after.stage).toBe("OPEN");
      expect(
        await owner.assignmentTarget.count({ where: { assignmentId: row.id } }),
      ).toBe(1);
    } else {
      expect(release).toMatchObject({
        status: "CANCELLED",
        reasons: ["LINKED_LESSON_CANCELLED"],
      });
      expect(after.stage).toBe("DRAFT");
      expect(
        await owner.assignmentTarget.count({ where: { assignmentId: row.id } }),
      ).toBe(0);
    }
  });

  it.each(["cancel", "replace", "delete"] as const)(
    "worker đua với %s, đúng một lịch được xử lý",
    async (operation) => {
      const row = await draft();
      const publishAt = later(1_500);
      const receipt = await schedule(row.id, publishAt);
      const editor = await getAssignmentEditor(actor(), row.id);
      const command = {
        expectedVersion: editor.version,
        draftToken: editor.draftToken,
        releaseId: receipt.releaseId,
      };
      await waitForDeparture(publishAt);
      const [worker, mutation] = await Promise.allSettled([
        runM05ScheduledPublish(ids.requestId),
        operation === "cancel"
          ? unscheduleAssignment(actor(), row.id, command)
          : operation === "replace"
            ? scheduleAssignment(actor(), row.id, {
                ...command,
                publishAt: later(HOUR),
              })
            : trashAssignment(actor(), row.id, command),
      ]);
      expect(worker.status).toBe("fulfilled");
      const after = await owner.assignment.findUnique({
        where: { id: row.id },
      });
      if (mutation.status === "rejected") {
        expect(after?.status).toBe("PUBLISHED");
        expect(mutation.reason).toMatchObject({
          code:
            operation === "delete"
              ? "ASSIGNMENT_DRAFT_STALE"
              : "ASSIGNMENT_ALREADY_PUBLISHED",
        });
      } else if (operation === "delete") {
        expect(after?.trashedAt).toBeInstanceOf(Date);
        const release = await owner.assignmentRelease.findUniqueOrThrow({
          where: { id: receipt.releaseId },
        });
        expect(release).toMatchObject({
          status: "CANCELLED",
          reasons: ["ASSIGNMENT_TRASHED"],
        });
      } else {
        expect(after?.status).toBe("DRAFT");
        const release = await owner.assignmentRelease.findUniqueOrThrow({
          where: { id: receipt.releaseId },
        });
        expect(release.status).toBe(
          operation === "cancel" ? "CANCELLED" : "SUPERSEDED",
        );
      }
    },
  );
});

describe("hẹn đăng không thành", () => {
  it("báo giáo viên, hiện ở Việc cần làm tới khi hẹn lại", async () => {
    const student = await makeStudent();
    const row = await draft({
      scope: "INDIVIDUAL",
      membershipIds: [student.membershipId],
    });
    const publishAt = later(1_500);
    await schedule(row.id, publishAt);
    await owner.membership.update({
      where: { id: student.membershipId },
      data: { status: "PAUSED" },
    });
    await waitForDeparture(publishAt);
    await runM05ScheduledPublish("it:publish");
    expect(await dispatch(M05_EVENTS.assignmentPublishFailed, row.id)).toBe(1);
    expect(await kinds(teacher.userId)).toEqual(["assignment_publish_failed"]);
    const todos = await assignmentTodos(actor(), { classId });
    expect(todos.publishFailed).toMatchObject({
      count: 1,
      items: [{ id: row.id }],
    });
    const editor = await getAssignmentEditor(actor(), row.id);
    expect(editor.publishFailedAt).toBeInstanceOf(Date);

    await owner.membership.update({
      where: { id: student.membershipId },
      data: { status: "ACTIVE" },
    });
    await owner.assignment.update({
      where: { id: row.id },
      data: { dueAt: null },
    });
    await schedule(row.id, later(HOUR));
    expect(
      (await assignmentTodos(actor(), { classId })).publishFailed.count,
    ).toBe(0);
  });
});

describe("vòng đời lớp", () => {
  const complete = async () => {
    const { version } = await owner.classroom.findUniqueOrThrow({
      where: { id: classId },
    });
    return completeClass(actor(), classId, {
      expectedVersion: version,
      completionMode: "RESULTS_ONLY",
      confirm: true,
    });
  };

  it("kết thúc lớp đóng bài, hủy hẹn, giữ yêu cầu nộp lại; mở lại lớp không mở bài", async () => {
    const student = await makeStudent();
    const second = await makeStudent();
    const { assignment, targets } = await fixture([student, second]);
    await m05Attempt(owner, { targetId: targets[0]!.id });
    const graded = await m05Attempt(owner, { targetId: targets[1]!.id });
    await m05Grade(owner, {
      attemptId: graded.id,
      teacherId: teacher.userId,
      state: "DRAFT",
    });
    const request = await m05Resubmit(owner, {
      targetId: targets[0]!.id,
      teacherId: teacher.userId,
    });
    const planned = await draft();
    await schedule(planned.id, later(HOUR));
    expect((await completionPreview(actor(), classId)).warnings).toMatchObject({
      assignmentsToClose: 1,
      assignmentSchedulesToCancel: 1,
      submissionsUngraded: 1,
      gradesNotReturned: 1,
    });

    await complete();
    const read = (id: string) =>
      owner.assignment.findUniqueOrThrow({ where: { id } });
    expect(await read(assignment.id)).toMatchObject({
      status: "CLOSED",
      closeReason: "CLASS_COMPLETED",
    });
    expect(await read(planned.id)).toMatchObject({
      status: "DRAFT",
      scheduledPublishAt: null,
    });
    expect((await getAssignmentEditor(actor(), planned.id)).stage).toBe(
      "DRAFT",
    );
    expect(
      await owner.resubmitRequest.findUniqueOrThrow({
        where: { id: request.id },
      }),
    ).toMatchObject({ status: "OPEN" });

    const { version } = await owner.classroom.findUniqueOrThrow({
      where: { id: classId },
    });
    await reopenClass(actor(), classId, {
      expectedVersion: version,
      reason: "Học thêm",
      membershipIds: [student.membershipId],
    });
    expect((await read(assignment.id)).status).toBe("CLOSED");
  });

  it("10 · kết thúc lớp đồng thời với hẹn công bố: không bài nào còn mở", async () => {
    await owner.workspaceUsage.update({
      where: { workspaceId: teacher.workspaceId },
      data: { classCount: 20 },
    });
    for (let round = 0; round < 20; round += 1) {
      classId = (
        await m03Class(owner, {
          workspaceId: teacher.workspaceId,
          teacherId: teacher.userId,
          tag: `${suffix}r${round}`,
        })
      ).id;
      await makeStudent();
      const row = await draft();
      const publishAt = later(1_000);
      await schedule(row.id, publishAt);
      await waitForDeparture(publishAt);
      await Promise.all([complete(), runM05ScheduledPublish(`it:${round}`)]);
      const after = await owner.assignment.findUniqueOrThrow({
        where: { id: row.id },
      });
      expect(after.status).not.toBe("PUBLISHED");
      expect(after.scheduledPublishAt).toBeNull();
      expect(after.publishedAt === null).toBe(after.status === "DRAFT");
    }
  }, 120_000);

  it("buổi nháp có bài tập: không xóa được, kết thúc lớp vẫn xong và giữ buổi", async () => {
    const lesson = (status: "DRAFT", days: number) =>
      m03Lesson(owner, {
        workspaceId: teacher.workspaceId,
        classId,
        teacherId: teacher.userId,
        startsAt: later(days * DAY),
        status,
      });
    const linked = await lesson("DRAFT", 2);
    const free = await lesson("DRAFT", 3);
    await fixture([], { lessonId: linked.id });
    const blocked = await rejects(
      deleteDraftLesson(actor(), linked.id, {
        expectedVersion: linked.version,
      }),
    );
    expect(blocked).toMatchObject({
      code: "LESSON_HAS_DEPENDENTS",
      details: { assignments: 1 },
    });
    expect((await completionPreview(actor(), classId)).warnings).toMatchObject({
      draftsToRemove: 1,
    });
    await complete();
    expect(
      await owner.lesson.findMany({ where: { classId }, select: { id: true } }),
    ).toEqual([{ id: linked.id }]);
    expect(free.id).not.toBe(linked.id);
  });
});

describe("dọn dẹp", () => {
  const asset = (student: Student) =>
    m05Asset(owner, {
      workspaceId: teacher.workspaceId,
      createdById: student.actor.id,
      purpose: "SUBMISSION_FILE",
    }).then((row) => row.id);
  const status = async (id: string) =>
    (await owner.mediaAsset.findUniqueOrThrow({ where: { id } })).status;
  const submitted = (targetId: string) =>
    m05CleanupForOutbox({
      id: `it-${randomUUID()}`,
      type: M05_EVENTS.submissionSubmitted,
      payload: { workspaceId: teacher.workspaceId, targetId },
    });

  it("thay bài: chỉ tệp không còn dùng bị gỡ; tệp của bài đã chấm được giữ", async () => {
    const student = await makeStudent();
    const second = await makeStudent();
    const { targets } = await fixture([student, second]);
    const targetId = targets[0]!.id;
    const [dropped, shared, graded, otherFile] = [
      await asset(student),
      await asset(student),
      await asset(student),
      await asset(second),
    ];
    const first = await m05Attempt(owner, { targetId, assetIds: [graded] });
    await m05Grade(owner, {
      attemptId: first.id,
      teacherId: teacher.userId,
      state: "DRAFT",
    });
    await m05Attempt(owner, { targetId, assetIds: [dropped, shared] });
    expect(await submitted(targetId)).toBe(0);
    await m05Attempt(owner, { targetId, assetIds: [shared] });
    const retained = await m05Attempt(owner, {
      targetId: targets[1]!.id,
      assetIds: [otherFile],
    });
    await requestSubmissionAgain(actor(), targets[1]!.id, {
      dueAt: null,
      reason: "Giữ lần nộp cũ",
    });
    expect(await submitted(targets[1]!.id)).toBe(0);
    expect(
      await owner.submissionAttempt.findUniqueOrThrow({
        where: { id: retained.id },
      }),
    ).toMatchObject({ state: "RETAINED" });
    expect(await submitted(targetId)).toBe(1);
    expect(await submitted(targetId)).toBe(0);
    expect(await status(dropped)).toBe("ORPHANED");
    for (const id of [shared, graded, otherFile])
      expect(await status(id)).toBe("READY");
  });

  it("đua với gắn tệp chữa: tệp của bản chấm cũ vẫn tải được", async () => {
    const student = await makeStudent();
    const { targets } = await fixture([student]);
    const first = await m05Attempt(owner, { targetId: targets[0]!.id });
    const oldGrade = await m05Grade(owner, {
      attemptId: first.id,
      teacherId: teacher.userId,
      state: "DRAFT",
    });
    const correction = await m05Asset(owner, {
      workspaceId: teacher.workspaceId,
      createdById: teacher.userId,
      purpose: "GRADE_FILE",
    });
    const key = correction.derivedObjectKey!;
    const bytes = "Tệp chữa của bản chấm thứ nhất";
    await storage.send(
      new PutObjectCommand({ Bucket: bucket, Key: key, Body: bytes }),
    );
    try {
      await whileWorkerWaits(
        async (tx) => {
          await tx.$queryRaw`SELECT 1 FROM "Workspace"
            WHERE id = ${teacher.workspaceId} FOR KEY SHARE`;
          await tx.$queryRaw`SELECT 1 FROM "GradeRevision"
            WHERE id = ${oldGrade.id} FOR UPDATE`;
          await tx.$queryRaw`SELECT 1 FROM "MediaAsset"
            WHERE id = ${correction.id} FOR UPDATE`;
        },
        () => cleanupM05Workspace(teacher.workspaceId, "it:attach-grade-file"),
        async (tx) => {
          await tx.gradeAttachment.create({
            data: {
              workspaceId: teacher.workspaceId,
              gradeRevisionId: oldGrade.id,
              assetId: correction.id,
              position: 0,
            },
          });
          await tx.gradeRevision.update({
            where: { id: oldGrade.id },
            data: { state: "RETURNED", returnedAt: new Date() },
          });
        },
      );
      await m05Grade(owner, { attemptId: first.id, teacherId: teacher.userId });
      await cleanupM05Workspace(
        teacher.workspaceId,
        "it:attach-grade-file-again",
      );
      expect(await status(correction.id)).toBe("READY");
      const file = await serveMemberAssignmentFile(
        student.actor,
        {
          membershipId: student.membershipId,
          assetId: correction.id,
        },
        { mode: "attachment", range: null },
      );
      expect(file.kind).toBe("stream");
      if (file.kind === "stream")
        expect(await readStream(file.body)).toBe(bytes);
    } finally {
      await storage.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
    }
  });

  it("đua với bản chấm đầu tiên của lần nộp vừa bị thay", async () => {
    const student = await makeStudent();
    const { targets } = await fixture([student]);
    const targetId = targets[0]!.id;
    const file = await asset(student);
    const first = await m05Attempt(owner, { targetId, assetIds: [file] });
    await m05Attempt(owner, { targetId });
    await whileWorkerWaits(
      async (tx) => {
        await tx.$queryRaw`SELECT 1 FROM "Workspace" WHERE id = ${teacher.workspaceId} FOR KEY SHARE`;
        await tx.$queryRaw`SELECT 1 FROM "AssignmentTarget" WHERE id = ${targetId} FOR UPDATE`;
        await tx.$queryRaw`SELECT 1 FROM "MediaAsset" WHERE id = ${file} FOR UPDATE`;
      },
      () => submitted(targetId),
      async (tx) => {
        // Mô phỏng giao dịch chấm bắt đầu trước lúc phát hiện tệp thừa.
        await tx.gradeRevision.create({
          data: {
            workspaceId: teacher.workspaceId,
            attemptId: first.id,
            number: 1,
            mode: "NUMERIC",
            maxScore: 10,
            graderId: teacher.userId,
          },
        });
      },
    );
    expect(await status(file)).toBe("READY");
    expect(await submitted(targetId)).toBe(0);
  });

  it("giữ nháp khi giáo viên mở lại bài trong lúc worker chờ khóa", async () => {
    const student = await makeStudent();
    const { assignment, targets } = await fixture([student]);
    const file = await asset(student);
    const draft = await m05Attempt(owner, {
      targetId: targets[0]!.id,
      state: "DRAFT",
      assetIds: [file],
    });
    await setAssignmentStatus(owner, assignment.id, "CLOSED");
    await owner.assignment.update({
      where: { id: assignment.id },
      data: { closedAt: later(-31 * DAY) },
    });
    await whileWorkerWaits(
      async (tx) => {
        await tx.$queryRaw`SELECT 1 FROM "Workspace" WHERE id = ${teacher.workspaceId} FOR KEY SHARE`;
        await tx.$queryRaw`SELECT 1 FROM "Classroom" WHERE id = ${classId} FOR SHARE`;
        await tx.$queryRaw`SELECT 1 FROM "Assignment" WHERE id = ${assignment.id} FOR UPDATE`;
      },
      () => cleanupM05Workspace(teacher.workspaceId, "it:reopen"),
      async (tx) => {
        await tx.assignment.update({
          where: { id: assignment.id },
          data: { status: "PUBLISHED", closedAt: null, closeReason: null },
        });
      },
    );
    expect(
      (
        await owner.submission.findUniqueOrThrow({
          where: { id: draft.submissionId },
        })
      ).draftAttemptId,
    ).toBe(draft.id);
    expect(await status(file)).toBe("READY");
  });

  it("một nháp dọn lỗi không chặn nháp sau", async () => {
    const student = await makeStudent();
    const drafts = [];
    for (let i = 0; i < 2; i += 1) {
      const { assignment, targets } = await fixture([student]);
      drafts.push(
        await m05Attempt(owner, { targetId: targets[0]!.id, state: "DRAFT" }),
      );
      await setAssignmentStatus(owner, assignment.id, "CLOSED");
      await owner.assignment.update({
        where: { id: assignment.id },
        data: { closedAt: later(-31 * DAY) },
      });
    }
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const lock = vi
      .spyOn(workerContext, "lockActiveWorkspace")
      .mockRejectedValueOnce(new Error("Test failure"));
    try {
      expect(
        (await cleanupM05Workspace(teacher.workspaceId, "it:draft-failure"))
          .drafts,
      ).toBe(1);
      expect(warn).toHaveBeenCalledTimes(1);
      expect(
        (await cleanupM05Workspace(teacher.workspaceId, "it:draft-retry"))
          .drafts,
      ).toBe(1);
      expect(
        await owner.submissionAttempt.count({
          where: { id: { in: drafts.map((row) => row.id) } },
        }),
      ).toBe(0);
    } finally {
      lock.mockRestore();
      warn.mockRestore();
    }
  });

  it("hằng ngày: nháp của bài đóng quá 30 ngày, tệp đã gỡ khỏi nháp", async () => {
    const student = await makeStudent();
    const old = await fixture([student]);
    const recent = await fixture([student]);
    const oldFile = await asset(student);
    const detached = await asset(student);
    const recentFile = await asset(student);
    await m05Attempt(owner, {
      targetId: old.targets[0]!.id,
      state: "DRAFT",
      assetIds: [oldFile],
    });
    const kept = await m05Attempt(owner, {
      targetId: recent.targets[0]!.id,
      state: "DRAFT",
      assetIds: [recentFile],
    });
    for (const { assignment } of [old, recent])
      await setAssignmentStatus(owner, assignment.id, "CLOSED");
    await owner.assignment.update({
      where: { id: old.assignment.id },
      data: { closedAt: later(-31 * DAY) },
    });

    await setWorkspace("LOCKED");
    try {
      expect(
        await cleanupM05Workspace(teacher.workspaceId, "it:locked"),
      ).toEqual({ drafts: 0, files: 0 });
    } finally {
      await setWorkspace("ACTIVE");
    }
    expect(
      (await cleanupM05Workspace(teacher.workspaceId, "it:daily")).drafts,
    ).toBe(1);
    const submission = (targetId: string) =>
      owner.submission.findFirstOrThrow({
        where: { targetId },
        include: { attempts: true },
      });
    expect(await submission(old.targets[0]!.id)).toMatchObject({
      draftAttemptId: null,
      attempts: [],
    });
    expect((await submission(recent.targets[0]!.id)).draftAttemptId).toBe(
      kept.id,
    );
    expect(await status(oldFile)).toBe("ORPHANED");
    expect(await status(detached)).toBe("ORPHANED");
    expect(await status(recentFile)).toBe("READY");
  });
});

it("11 · dọn tệp đồng thời với nộp bài: bài đã nộp luôn đủ tệp, dung lượng trừ một lần", async () => {
  const ws = teacher.workspaceId;
  const dropped: string[] = [];
  for (let round = 0; round < 20; round += 1) {
    const student = await makeStudent();
    const { assignment, targets } = await fixture([student]);
    const asset = () =>
      m05Asset(owner, {
        workspaceId: ws,
        createdById: student.actor.id,
        purpose: "SUBMISSION_FILE",
      }).then((row) => row.id);
    const [gone, kept] = [await asset(), await asset()];
    await m05Attempt(owner, {
      targetId: targets[0]!.id,
      state: round % 2 === 0 ? "DRAFT" : "SUBMITTED",
      assetIds: [gone, kept],
    });
    const base = { membershipId: student.membershipId };
    const { draft: opened } = await writeStudentDraft(
      student.actor,
      assignment.id,
      { action: "open", ...base },
    );
    await writeStudentDraft(student.actor, assignment.id, {
      action: "detach",
      ...base,
      attemptId: opened!.attemptId,
      assetId: gone,
    });
    const submission = () =>
      owner.submission.findFirstOrThrow({
        where: { targetId: targets[0]!.id },
        include: {
          draftAttempt: true,
          currentAttempt: { include: { files: true } },
        },
      });
    const ready = (await submission()).draftAttempt!;
    await Promise.all([
      submitStudentAssignment(student.actor, assignment.id, {
        ...base,
        attemptId: ready.id,
        expectedVersion: ready.version,
      }),
      cleanupM05Workspace(ws, `it:sweep-${round}`),
      cleanupM05Workspace(ws, `it:sweep-again-${round}`),
    ]);
    const { currentAttempt } = await submission();
    expect(currentAttempt!.id).toBe(ready.id);
    expect(currentAttempt!.files.map((file) => file.assetId)).toEqual([kept]);
    dropped.push(gone);
    const states = await owner.mediaAsset.findMany({
      where: { id: kept },
      select: { status: true },
    });
    expect(states).toEqual([{ status: "READY" }]);
  }
  await cleanupM05Workspace(ws, "it:sweep-last");
  const assets = await owner.mediaAsset.findMany({
    where: { id: { in: dropped } },
  });
  expect(new Set(assets.map((row) => row.status))).toEqual(
    new Set(["ORPHANED"]),
  );

  // Hết thời gian chờ: hai lượt xóa chạy cùng lúc chỉ trả dung lượng một lần.
  await owner.mediaAsset.updateMany({
    where: { id: { in: dropped } },
    data: { deletedAt: new Date() },
  });
  const total = 1_000_000n;
  await owner.workspaceUsage.update({
    where: { workspaceId: ws },
    data: { readyBytes: total, submissionBytes: total },
  });
  await Promise.allSettled([
    purgeMarkedObjects(ws, "it:purge-a"),
    purgeMarkedObjects(ws, "it:purge-b"),
  ]);
  await purgeMarkedObjects(ws, "it:purge-c");
  expect(
    await owner.mediaAsset.count({
      where: { id: { in: dropped }, status: "DELETED" },
    }),
  ).toBe(20);
  expect(
    await owner.workspaceUsage.findUniqueOrThrow({
      where: { workspaceId: ws },
    }),
  ).toMatchObject({
    readyBytes: total - 20_000n,
    submissionBytes: total - 20_000n,
  });
}, 120_000);

it("thay bài sau khi giáo viên hủy yêu cầu nộp lại vẫn tính vào số lần thay", async () => {
  const student = await makeStudent();
  const { assignment, targets } = await fixture([student]);
  const submit = async () => {
    const base = { membershipId: student.membershipId };
    const { draft: opened } = await writeStudentDraft(
      student.actor,
      assignment.id,
      { action: "open", ...base },
    );
    const saved = await writeStudentDraft(student.actor, assignment.id, {
      action: "save",
      ...base,
      attemptId: opened!.attemptId,
      expectedVersion: opened!.version,
      text: `Bài làm ${++seq}`,
      links: [],
    });
    return submitStudentAssignment(student.actor, assignment.id, {
      ...base,
      attemptId: opened!.attemptId,
      expectedVersion: saved.version,
    });
  };
  const count = async () =>
    (
      await owner.submission.findFirstOrThrow({
        where: { targetId: targets[0]!.id },
      })
    ).replacementCount;
  const first = await submit();
  const ask = () =>
    requestSubmissionAgain(actor(), targets[0]!.id, {
      dueAt: null,
      reason: "Xem lại",
    });
  await cancelSubmissionAgain(actor(), targets[0]!.id, await ask());
  expect((await submit()).replacedAttemptId).toBe(first.attemptId);
  expect(await count()).toBe(1);
  expect(
    await owner.submissionAttempt.findUniqueOrThrow({
      where: { id: first.attemptId },
    }),
  ).toMatchObject({ state: "RETAINED" });
  // Trả lời yêu cầu nộp lại không phải tự thay.
  await ask();
  expect((await submit()).replacedAttemptId).toBeNull();
  expect(await count()).toBe(1);
});
