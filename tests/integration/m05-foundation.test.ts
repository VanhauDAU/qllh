import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DeleteObjectCommand, ListObjectsV2Command } from "@aws-sdk/client-s3";
import { listenChannels, REALTIME_CHANNEL } from "@qllh/database/listen";
import { canSubmit, formatLessonCode } from "@qllh/domain";
import {
  acceptInvitation,
  assignOpenAssignments,
  cancelMemberUpload,
  changeMembership,
  completeMemberUpload,
  createMemberUpload,
  createUpload,
  getMemberUploadStatus,
  getUploadStatus,
  issueClassInvitations,
  lockMemberAssignment,
  memberAssignment,
  memberAssignmentDetail,
  memberAssignments,
  memberResults,
  memberSubmission,
  memberTransaction,
  openMemberDispute,
  openMemberDraft,
  processUploadedObject,
  provisionTeacher,
  readNotifications,
  saveMemberDraft,
  serveMemberAssignmentFile,
  serveTeacherObject,
  signalAssignment,
  studentReadTransaction,
  submitMemberDraft,
  teacherTransaction,
  withdrawMemberDispute,
  withM05Errors,
} from "@qllh/services";
import {
  m04Bucket,
  m04Storage,
} from "../../backend/services/src/m04/storage/s3";
import {
  cleanupFixtures,
  fixtureAdmin,
  fixtureIds,
  owner,
} from "../support/m01-fixtures";
import { m03Class, m03Membership, m03Student } from "../support/m03-fixtures";
import { m04Document } from "../support/m04-fixtures";
import {
  m05Asset,
  m05Assignment,
  m05Attempt,
  m05Grade,
  m05Resubmit,
  m05Revision,
  setAssignmentStatus,
} from "../support/m05-fixtures";

/*
 * Nền M05 trên PostgreSQL + RustFS thật: hàm SQL của học viên, RLS, trigger bất
 * biến, tải tệp, giao bài khi vào lớp, tín hiệu. Dữ liệu tạm theo `suffix`.
 */
const suffix = randomUUID().slice(0, 8);
const ids = fixtureIds(suffix);
const HOUR = 3_600_000;
const later = (hours = 24) => new Date(Date.now() + hours * HOUR);
let seq = 0;

type Teacher = { userId: string; workspaceId: string };
type Student = {
  actor: { id: string; role: "STUDENT"; email: string; requestId: string };
  studentId: string;
  membershipId: string;
};
let teacher: Teacher;
let other: Teacher;
let classId: string;
let an: Student;
let binh: Student;

const teacherActor = (t: Teacher) => ({
  id: t.userId,
  role: "TEACHER" as const,
  requestId: ids.requestId,
});

async function makeTeacher(name: string): Promise<Teacher> {
  const adminId = await fixtureAdmin(suffix);
  return provisionTeacher(
    { id: adminId, role: "ADMIN", requestId: ids.requestId },
    {
      name: `Giáo viên ${name}`,
      email: ids.email(name),
      phoneE164: `+847${String(Date.now()).slice(-6)}${String(seq++).padStart(2, "0")}`,
      workspaceName: `M05 ${name} ${suffix}`,
      workspaceSlug: `m05-${name}-${suffix}`,
    },
  );
}

async function makeStudent(
  name: string,
  history?: Parameters<typeof m03Membership>[1]["history"],
): Promise<Student> {
  const { user, student } = await m03Student(owner, {
    workspaceId: teacher.workspaceId,
    suffix,
    name,
    code: `HV9${String(++seq).padStart(3, "0")}`,
  });
  const membership = await m03Membership(owner, {
    workspaceId: teacher.workspaceId,
    classId,
    studentId: student.id,
    joinedAt: new Date(Date.now() - 48 * HOUR),
    history,
  });
  return {
    actor: {
      id: user.id,
      role: "STUDENT",
      email: user.email,
      requestId: ids.requestId,
    },
    studentId: student.id,
    membershipId: membership.id,
  };
}

const assign = (
  input: Partial<Parameters<typeof m05Assignment>[1]> = {},
  students: Student[] = [an],
) =>
  m05Assignment(owner, {
    workspaceId: teacher.workspaceId,
    teacherId: teacher.userId,
    classId,
    dueAt: later(),
    membershipIds: students.map((s) => s.membershipId),
    ...input,
  });

async function rejects(work: () => Promise<unknown>) {
  try {
    await work();
  } catch (error) {
    return error as { code?: string; status?: number; message: string };
  }
  throw new Error("expected rejection");
}

const asMember = <T>(
  s: Student,
  work: Parameters<typeof memberTransaction<T>>[2],
) => withM05Errors(() => memberTransaction(s.actor, s.membershipId, work));

const openDraft = (s: Student, assignmentId: string, copyCurrent = false) =>
  asMember(s, async ({ tx }) => {
    const { row } = await lockMemberAssignment(tx, assignmentId);
    return openMemberDraft(tx, row, { copyCurrent });
  });

/** Như service nộp bài: khóa → quyết định hạn → ghi. */
const submit = (
  s: Student,
  assignmentId: string,
  attemptId: string,
  expectedVersion: number,
) =>
  asMember(s, async ({ tx }) => {
    const { state, now } = await lockMemberAssignment(tx, assignmentId);
    const decision = canSubmit(state, now);
    if (!decision.allowed) throw new Error(decision.reason);
    return submitMemberDraft(tx, {
      attemptId,
      expectedVersion,
      late: decision.late,
    });
  });

async function write(s: Student, assignmentId: string, text: string) {
  const draft = await openDraft(s, assignmentId);
  const version = await asMember(s, ({ tx }) =>
    saveMemberDraft(tx, {
      attemptId: draft.attemptId,
      expectedVersion: draft.version,
      text,
      links: [],
    }),
  );
  return { ...draft, version };
}

const read = <T>(
  s: Student,
  work: Parameters<typeof studentReadTransaction<T>>[1],
) => studentReadTransaction(s.actor, work);

beforeAll(async () => {
  teacher = await makeTeacher("gv");
  other = await makeTeacher("khac");
  classId = (
    await m03Class(owner, {
      workspaceId: teacher.workspaceId,
      teacherId: teacher.userId,
      tag: `A${suffix}`,
    })
  ).id;
  an = await makeStudent("an");
  binh = await makeStudent("binh");
});

afterAll(async () => {
  for (const t of [teacher, other].filter(Boolean)) {
    const page = await m04Storage.send(
      new ListObjectsV2Command({
        Bucket: m04Bucket(),
        Prefix: `ws/${t.workspaceId}/`,
      }),
    );
    for (const item of page.Contents ?? [])
      await m04Storage.send(
        new DeleteObjectCommand({ Bucket: m04Bucket(), Key: item.Key! }),
      );
  }
  await cleanupFixtures(suffix);
});

describe("nộp bài", () => {
  it("nháp → nộp → thay bài: lần cũ bị thay, mã BN cấp một lần", async () => {
    const { assignment } = await assign();
    const draft = await write(an, assignment.id, "Lần một");
    expect((await openDraft(an, assignment.id)).attemptId).toBe(
      draft.attemptId,
    );
    const first = await submit(
      an,
      assignment.id,
      draft.attemptId,
      draft.version,
    );
    expect(first).toMatchObject({
      replacedAttemptId: null,
      resubmitRequestId: null,
    });

    const copy = await openDraft(an, assignment.id, true);
    expect(copy.submissionId).toBe(draft.submissionId);
    const rows = await read(an, (tx) =>
      memberSubmission(tx, an.membershipId, assignment.id),
    );
    expect(rows.map((row) => [row.number, row.state, row.text])).toEqual([
      [2, "DRAFT", "Lần một"],
      [1, "SUBMITTED", "Lần một"],
    ]);
    const second = await submit(an, assignment.id, copy.attemptId, 0);
    expect(second.replacedAttemptId).toBe(draft.attemptId);
    const list = await read(an, (tx) => memberAssignment(tx, assignment.id));
    expect(list).toMatchObject({
      currentNumber: 2,
      currentState: "SUBMITTED",
      replacementCount: 1,
      hasDraft: false,
      late: false,
    });
    expect(list!.submissionCode).toMatch(/^BN\d+$/);
  });

  it("hai lần mở bài đầu tiên cùng lúc chỉ tạo một bài nộp", async () => {
    const { assignment, targets } = await assign();
    const drafts = await Promise.all([
      openDraft(an, assignment.id),
      openDraft(an, assignment.id),
    ]);
    expect(drafts[0].attemptId).toBe(drafts[1].attemptId);
    expect(
      await owner.submission.count({ where: { targetId: targets[0]!.id } }),
    ).toBe(1);
  });

  it("từ chối bài rỗng, lệch phiên bản, và không làm mất bài đang có", async () => {
    const { assignment } = await assign();
    const empty = await openDraft(an, assignment.id);
    expect(
      (await rejects(() => submit(an, assignment.id, empty.attemptId, 0))).code,
    ).toBe("SUBMISSION_EMPTY");
    const draft = await write(an, assignment.id, "Nội dung");
    expect(
      (
        await rejects(() =>
          submit(an, assignment.id, draft.attemptId, draft.version - 1),
        )
      ).code,
    ).toBe("SUBMISSION_DRAFT_STALE");
    expect(
      (
        await rejects(() =>
          asMember(an, ({ tx }) =>
            saveMemberDraft(tx, {
              attemptId: draft.attemptId,
              expectedVersion: 0,
              text: "Thiết bị cũ",
              links: [],
            }),
          ),
        )
      ).code,
    ).toBe("SUBMISSION_DRAFT_STALE");
    await submit(an, assignment.id, draft.attemptId, draft.version);
    const next = await openDraft(an, assignment.id);
    await rejects(() => submit(an, assignment.id, next.attemptId, 0));
    expect(
      await read(an, (tx) => memberAssignment(tx, assignment.id)),
    ).toMatchObject({ currentAttemptId: draft.attemptId });
  });

  it("muộn: ghi nhận khi được phép, chặn khi không", async () => {
    const closed = await assign({ dueAt: new Date(Date.now() - HOUR) });
    const draft = await write(an, closed.assignment.id, "Trễ");
    expect(
      (
        await rejects(() =>
          submit(an, closed.assignment.id, draft.attemptId, draft.version),
        )
      ).message,
    ).toBe("DEADLINE_PASSED");
    const late = await assign({
      dueAt: new Date(Date.now() - HOUR),
      allowLate: true,
    });
    const lateDraft = await write(an, late.assignment.id, "Trễ");
    await submit(
      an,
      late.assignment.id,
      lateDraft.attemptId,
      lateDraft.version,
    );
    expect(
      await read(an, (tx) => memberAssignment(tx, late.assignment.id)),
    ).toMatchObject({ late: true });
  });

  it("đã trả kết quả thì không thay được; nộp lại giữ lần cũ và điểm cũ", async () => {
    const { assignment, targets } = await assign();
    const first = await m05Attempt(owner, { targetId: targets[0]!.id });
    await m05Grade(owner, {
      attemptId: first.id,
      teacherId: teacher.userId,
      score: 6,
    });
    const blocked = await write(an, assignment.id, "Sửa");
    // Hàm SQL tự chặn kể cả khi service quên gọi canSubmit (Q04).
    expect(
      (
        await rejects(() =>
          asMember(an, ({ tx }) =>
            submitMemberDraft(tx, {
              attemptId: blocked.attemptId,
              expectedVersion: blocked.version,
              late: false,
            }),
          ),
        )
      ).code,
    ).toBeTruthy();

    const request = await m05Resubmit(owner, {
      targetId: targets[0]!.id,
      teacherId: teacher.userId,
    });
    const result = await submit(
      an,
      assignment.id,
      blocked.attemptId,
      blocked.version,
    );
    expect(result).toMatchObject({
      replacedAttemptId: null,
      resubmitRequestId: request.id,
    });
    expect(
      await owner.resubmitRequest.findUniqueOrThrow({
        where: { id: request.id },
      }),
    ).toMatchObject({ status: "FULFILLED" });
    // Lần mới chưa chấm: điểm chính thức vẫn là của lần được giữ.
    const row = await read(an, (tx) => memberAssignment(tx, assignment.id));
    expect(Number(row!.officialScore)).toBe(6);
    expect(row!.currentReturned).toBe(false);
  });
});

describe("quyền và riêng tư", () => {
  it("bài riêng: học viên khác không thấy và nhận 404", async () => {
    const { assignment } = await assign({ scope: "INDIVIDUAL" });
    expect(await read(binh, (tx) => memberAssignment(tx, assignment.id))).toBe(
      null,
    );
    expect(
      await read(binh, (tx) =>
        memberAssignmentDetail(tx, an.membershipId, assignment.id),
      ),
    ).toEqual([]);
    const error = await rejects(() => openDraft(binh, assignment.id));
    expect(error).toMatchObject({ code: "ASSIGNMENT_NOT_FOUND", status: 404 });
  });

  it("không dùng được membership của người khác", async () => {
    const { assignment } = await assign();
    const draft = await write(an, assignment.id, "Bài của An");
    await rejects(() =>
      memberTransaction(binh.actor, an.membershipId, async () => null),
    );
    expect(
      await read(binh, (tx) =>
        memberSubmission(tx, an.membershipId, assignment.id),
      ),
    ).toEqual([]);
    expect(
      (
        await rejects(() =>
          asMember(binh, ({ tx }) =>
            saveMemberDraft(tx, {
              attemptId: draft.attemptId,
              expectedVersion: draft.version,
              text: "Sửa trộm",
              links: [],
            }),
          ),
        )
      ).code,
    ).toBe("SUBMISSION_NOT_FOUND");
  });

  it("học viên không đọc/ghi thẳng bảng; giáo viên khác không thấy gì", async () => {
    const { assignment } = await assign();
    await write(an, assignment.id, "x");
    const direct = await read(an, async (tx) => [
      await tx.assignment.count(),
      await tx.submissionAttempt.count(),
      await tx.gradeRevision.count(),
      await tx.gradePrivateNote.count(),
    ]);
    expect(direct).toEqual([0, 0, 0, 0]);
    await rejects(() =>
      asMember(an, ({ tx }) =>
        tx.submission.create({
          data: {
            workspaceId: teacher.workspaceId,
            targetId: "x",
            code: "BN1",
          },
        }),
      ),
    );
    const foreign = await teacherTransaction(
      teacherActor(other),
      { write: false },
      ({ tx }) => tx.assignment.count(),
    );
    expect(foreign).toBe(0);
  });

  it("giáo viên không thấy nội dung nháp học viên, chỉ thấy bài đã nộp", async () => {
    const { assignment } = await assign();
    const draft = await write(an, assignment.id, "Nháp riêng tư");
    const seen = () =>
      teacherTransaction(teacherActor(teacher), { write: false }, ({ tx }) =>
        tx.submissionAttempt.findFirst({ where: { id: draft.attemptId } }),
      );
    expect(await seen()).toBeNull();
    await submit(an, assignment.id, draft.attemptId, draft.version);
    expect(await seen()).toMatchObject({ text: "Nháp riêng tư" });
  });

  it("kết quả nháp và ghi chú riêng không lộ cho học viên", async () => {
    const { assignment, targets } = await assign();
    const attempt = await m05Attempt(owner, { targetId: targets[0]!.id });
    const grade = await m05Grade(owner, {
      attemptId: attempt.id,
      teacherId: teacher.userId,
      state: "DRAFT",
      feedback: "NHÁP-BÍ-MẬT",
    });
    await owner.gradePrivateNote.create({
      data: {
        attemptId: attempt.id,
        workspaceId: teacher.workspaceId,
        body: "GHI-CHÚ-RIÊNG",
        updatedById: teacher.userId,
      },
    });
    const dump = async () =>
      JSON.stringify(
        await read(an, async (tx) => [
          await memberAssignment(tx, assignment.id),
          await memberResults(tx, an.membershipId, assignment.id),
          await memberSubmission(tx, an.membershipId, assignment.id),
        ]),
      );
    expect(await dump()).not.toMatch(/NHÁP-BÍ-MẬT|GHI-CHÚ-RIÊNG/);
    await owner.gradeRevision.update({
      where: { id: grade.id },
      data: { state: "RETURNED", returnedAt: new Date() },
    });
    const returned = await dump();
    expect(returned).toContain("NHÁP-BÍ-MẬT");
    expect(returned).not.toContain("GHI-CHÚ-RIÊNG");
  });

  it("chế độ đọc theo trạng thái trong lớp", async () => {
    const past = new Date(Date.now() - HOUR);
    const paused = await makeStudent("paused", [
      { toStatus: "PAUSED", at: past },
    ]);
    const done = await makeStudent("done", [
      { toStatus: "COMPLETED", at: past },
    ]);
    const gone = await makeStudent("gone", [
      { toStatus: "WITHDRAWN", at: past },
    ]);
    const everyone = [paused, done, gone];
    const untouched = await assign({}, everyone);
    const submitted = await assign({}, everyone);
    for (const target of submitted.targets)
      await m05Attempt(owner, { targetId: target.id });
    const view = async (s: Student) => {
      const rows = await read(s, (tx) => memberAssignments(tx, s.membershipId));
      const pick = (id: string) =>
        rows.find((row) => row.assignmentId === id)?.contentReadable ?? null;
      return [pick(untouched.assignment.id), pick(submitted.assignment.id)];
    };
    expect(await view(paused)).toEqual([true, true]);
    expect(await view(done)).toEqual([false, false]);
    expect(await view(gone)).toEqual([null, false]);
    // Tạm nghỉ: xem được, khóa vẫn trả trạng thái để service báo đúng lý do.
    const decision = await asMember(paused, async ({ tx }) => {
      const locked = await lockMemberAssignment(tx, untouched.assignment.id);
      return canSubmit(locked.state, locked.now);
    });
    expect(decision.reason).toBe("MEMBER_NOT_ACTIVE");
  });

  it("thu hồi: người chưa nộp mất bài, người đã nộp còn bài và kết quả", async () => {
    const { assignment, targets } = await assign({}, [an, binh]);
    await m05Attempt(owner, { targetId: targets[0]!.id });
    await setAssignmentStatus(owner, assignment.id, "WITHDRAWN");
    expect(
      await read(an, (tx) => memberAssignment(tx, assignment.id)),
    ).toMatchObject({ status: "WITHDRAWN", contentReadable: false });
    expect(
      await read(binh, (tx) => memberAssignment(tx, assignment.id)),
    ).toBeNull();
  });
});

describe("bất biến ở database", () => {
  it("bản đề đã công bố, bài đã nộp, kết quả đã trả không sửa được", async () => {
    const { revisionId, targets } = await assign();
    const attempt = await m05Attempt(owner, { targetId: targets[0]!.id });
    const grade = await m05Grade(owner, {
      attemptId: attempt.id,
      teacherId: teacher.userId,
    });
    for (const work of [
      () =>
        owner.assignmentRevision.update({
          where: { id: revisionId },
          data: { body: "Đổi lén" },
        }),
      () =>
        owner.submissionAttempt.update({
          where: { id: attempt.id },
          data: { text: "Đổi lén" },
        }),
      () =>
        owner.gradeRevision.update({
          where: { id: grade.id },
          data: { score: 10 },
        }),
    ])
      expect((await rejects(work)).message).toContain("M05_FROZEN");
  });

  it("không giao bài cho học viên lớp khác", async () => {
    const second = await m03Class(owner, {
      workspaceId: teacher.workspaceId,
      teacherId: teacher.userId,
      tag: `B${suffix}`,
    });
    const error = await rejects(() => assign({ classId: second.id }, [an]));
    expect(error.message).toContain("M05_LINK_MISMATCH");
  });

  it("đề đổi yêu cầu sau khi nộp: bài cũ giữ bản đề cũ", async () => {
    const { assignment, revisionId, targets } = await assign({ title: "Đề 1" });
    const attempt = await m05Attempt(owner, { targetId: targets[0]!.id });
    await m05Revision(owner, {
      assignmentId: assignment.id,
      teacherId: teacher.userId,
      title: "Đề 2",
    });
    expect(attempt.revisionId).toBe(revisionId);
    const [row, detail] = await read(an, async (tx) => [
      await memberAssignment(tx, assignment.id),
      await memberAssignmentDetail(tx, an.membershipId, assignment.id),
    ]);
    expect(row).toMatchObject({ title: "Đề 2", changedAfterSubmit: true });
    expect(detail.map((item) => [item.title, item.isCurrent])).toEqual([
      ["Đề 2", true],
      ["Đề 1", false],
    ]);
  });
});

describe("kết quả và đề nghị xem lại", () => {
  it("bản sửa thành chính thức; mở, trùng, rút đề nghị", async () => {
    const { assignment, targets } = await assign();
    const attempt = await m05Attempt(owner, { targetId: targets[0]!.id });
    const base = { attemptId: attempt.id, teacherId: teacher.userId };
    const first = await m05Grade(owner, { ...base, score: 5 });
    const second = await m05Grade(owner, { ...base, score: 7.25 });
    const rows = await read(an, (tx) =>
      memberResults(tx, an.membershipId, assignment.id),
    );
    expect(
      rows.map((row) => [row.gradeId, Number(row.score), row.isOfficial]),
    ).toEqual(
      expect.arrayContaining([
        [first.id, 5, false],
        [second.id, 7.25, true],
      ]),
    );
    const open = () =>
      asMember(an, ({ tx }) =>
        openMemberDispute(tx, { gradeRevisionId: second.id, body: "Xem lại" }),
      );
    const disputeId = await open();
    expect((await rejects(open)).code).toBe("DISPUTE_EXISTS");
    expect(
      (
        await rejects(() =>
          asMember(binh, ({ tx }) => withdrawMemberDispute(tx, disputeId)),
        )
      ).code,
    ).toBe("DISPUTE_NOT_FOUND");
    await asMember(an, ({ tx }) => withdrawMemberDispute(tx, disputeId));
    expect(
      await owner.gradeDispute.findUniqueOrThrow({ where: { id: disputeId } }),
    ).toMatchObject({ status: "WITHDRAWN" });
  });

  it("quá hạn đề nghị xem lại", async () => {
    const { targets } = await assign();
    const attempt = await m05Attempt(owner, { targetId: targets[0]!.id });
    const grade = await m05Grade(owner, {
      attemptId: attempt.id,
      teacherId: teacher.userId,
      returnedAt: new Date(Date.now() - 8 * 24 * HOUR),
    });
    expect(
      (
        await rejects(() =>
          asMember(an, ({ tx }) =>
            openMemberDispute(tx, { gradeRevisionId: grade.id, body: "Muộn" }),
          ),
        )
      ).code,
    ).toBe("DISPUTE_WINDOW_CLOSED");
  });
});

describe("tệp", () => {
  const PDF = Buffer.concat([
    Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\n"),
    Buffer.alloc(1500, 0x20),
    Buffer.from("\ntrailer<<>>\n%%EOF\n"),
  ]);
  const ticketFor = (s: Student, assignmentId: string, bytes = PDF.length) =>
    createMemberUpload(s.actor, {
      purpose: "SUBMISSION_FILE",
      name: "bai-lam.pdf",
      bytes,
      declaredMime: "application/pdf",
      context: { membershipId: s.membershipId, assignmentId },
    });

  it("tải thật: dự trữ → PUT → kiểm → nộp; đúng người mới mở được", async () => {
    const { assignment } = await assign();
    // Chưa mở nháp thì chưa có chỗ gắn tệp.
    expect((await rejects(() => ticketFor(an, assignment.id))).code).toBe(
      "SUBMISSION_NOT_FOUND",
    );
    const draft = await openDraft(an, assignment.id);
    const ticket = await ticketFor(an, assignment.id);
    expect(
      (await rejects(() => submit(an, assignment.id, draft.attemptId, 0))).code,
    ).toBe("OBJECT_NOT_READY");
    const put = await fetch(ticket.url!, {
      method: "PUT",
      headers: { "content-type": "application/pdf" },
      body: new Uint8Array(PDF),
    });
    expect(put.ok).toBe(true);
    // Không đụng được lượt tải của người khác, kể cả giáo viên.
    expect(
      (
        await rejects(() =>
          completeMemberUpload(binh.actor, ticket.uploadId, {}),
        )
      ).code,
    ).toBe("UPLOAD_NOT_FOUND");
    await rejects(() =>
      getUploadStatus(teacherActor(teacher), ticket.uploadId),
    );
    await completeMemberUpload(an.actor, ticket.uploadId, {});
    await processUploadedObject({
      assetId: ticket.uploadId,
      workspaceId: teacher.workspaceId,
      requestId: ids.requestId,
    });
    expect(
      await getMemberUploadStatus(an.actor, ticket.uploadId),
    ).toMatchObject({ status: "READY" });

    const options = { mode: "inline" as const, range: null };
    const file = { membershipId: an.membershipId, assetId: ticket.uploadId };
    const byTeacher = () =>
      serveTeacherObject(teacherActor(teacher), ticket.uploadId, options);
    expect(
      (await serveMemberAssignmentFile(an.actor, file, options)).kind,
    ).not.toBe("empty");
    expect(await rejects(byTeacher)).toMatchObject({ status: 404 });
    for (const membershipId of [an.membershipId, binh.membershipId])
      expect(
        await rejects(() =>
          serveMemberAssignmentFile(
            binh.actor,
            { ...file, membershipId },
            options,
          ),
        ),
      ).toMatchObject({ status: 404 });

    await submit(an, assignment.id, draft.attemptId, 0);
    expect((await byTeacher()).kind).not.toBe("empty");
    const usage = await owner.workspaceUsage.findUniqueOrThrow({
      where: { workspaceId: teacher.workspaceId },
    });
    expect(Number(usage.submissionBytes)).toBeGreaterThanOrEqual(PDF.length);
  });

  it("hủy lượt tải: gỡ khỏi nháp, trả dung lượng; chặn tệp quá lớn và quá số lượng", async () => {
    const { assignment } = await assign();
    const draft = await openDraft(an, assignment.id);
    const reserved = async () =>
      (
        await owner.workspaceUsage.findUniqueOrThrow({
          where: { workspaceId: teacher.workspaceId },
        })
      ).reservedBytes;
    const before = await reserved();
    const ticket = await ticketFor(an, assignment.id);
    expect((await reserved()) - before).toBe(BigInt(PDF.length));
    await cancelMemberUpload(an.actor, ticket.uploadId);
    expect(await reserved()).toBe(before);
    expect(
      await owner.submissionFile.count({
        where: { attemptId: draft.attemptId },
      }),
    ).toBe(0);
    expect(
      (await rejects(() => ticketFor(an, assignment.id, 50_000_001))).code,
    ).toBe("FILE_TOO_LARGE");
    const tickets = [];
    for (let i = 0; i < 5; i += 1)
      tickets.push(await ticketFor(an, assignment.id));
    expect((await rejects(() => ticketFor(an, assignment.id))).code).toBe(
      "SUBMISSION_LIMIT",
    );
    for (const item of tickets)
      await cancelMemberUpload(an.actor, item.uploadId);
  });

  it("hết dung lượng: học viên chỉ nhận mã lỗi, không có số liệu kho", async () => {
    const { assignment } = await assign();
    await openDraft(an, assignment.id);
    const where = { workspaceId: teacher.workspaceId };
    const usage = await owner.workspaceUsage.findUniqueOrThrow({ where });
    const limit = await owner.workspaceLimit.findUniqueOrThrow({ where });
    await owner.workspaceUsage.update({
      where,
      data: { readyBytes: limit.storageBytes },
    });
    try {
      const error = await rejects(() => ticketFor(an, assignment.id));
      expect(error).toMatchObject({ code: "QUOTA_EXCEEDED" });
      expect((error as { details?: unknown }).details).toBeUndefined();
    } finally {
      await owner.workspaceUsage.update({
        where,
        data: { readyBytes: usage.readyBytes },
      });
    }
  });

  it("tệp đề và tệp chữa: mở theo quyền bài, tệp chữa chỉ sau khi trả", async () => {
    const { version, asset } = await m04Document(owner, {
      workspaceId: teacher.workspaceId,
      teacherId: teacher.userId,
    });
    const { assignment, targets } = await assign({ versionIds: [version.id] });
    const can = (s: Student, assetId: string) =>
      read(s, async (tx) => {
        const [row] = await tx.$queryRaw<Array<{ id: string | null }>>`
          SELECT m05_member_can_read_file(${assetId}, ${s.membershipId}) AS id`;
        return Boolean(row?.id);
      });
    expect(await can(an, asset.id)).toBe(true);
    expect(await can(binh, asset.id)).toBe(false);
    const [content] = await read(an, (tx) =>
      memberAssignmentDetail(tx, an.membershipId, assignment.id),
    );
    expect(content!.attachments).toMatchObject([
      { assetId: asset.id, ready: true },
    ]);

    const attempt = await m05Attempt(owner, { targetId: targets[0]!.id });
    const feedback = await m05Asset(owner, {
      workspaceId: teacher.workspaceId,
      createdById: teacher.userId,
      purpose: "GRADE_FILE",
    });
    const grade = await m05Grade(owner, {
      attemptId: attempt.id,
      teacherId: teacher.userId,
      state: "DRAFT",
      assetIds: [feedback.id],
    });
    expect(await can(an, feedback.id)).toBe(false);
    await owner.gradeRevision.update({
      where: { id: grade.id },
      data: { state: "RETURNED", returnedAt: new Date() },
    });
    expect(await can(an, feedback.id)).toBe(true);
    expect(await can(binh, feedback.id)).toBe(false);
  });

  it("tệp chữa: giáo viên chỉ tải vào bản chấm nháp của mình", async () => {
    const { targets } = await assign();
    const attempt = await m05Attempt(owner, { targetId: targets[0]!.id });
    const grade = await m05Grade(owner, {
      attemptId: attempt.id,
      teacherId: teacher.userId,
      state: "DRAFT",
    });
    const upload = (t: Teacher) =>
      createUpload(teacherActor(t), {
        purpose: "GRADE_FILE",
        name: "chua.pdf",
        bytes: 2000,
        declaredMime: "application/pdf",
        context: { gradeRevisionId: grade.id },
      });
    const ticket = await upload(teacher);
    expect(
      await owner.gradeAttachment.findFirst({
        where: { gradeRevisionId: grade.id },
      }),
    ).toMatchObject({ assetId: ticket.uploadId });
    expect((await rejects(() => upload(other))).code).toBe("GRADE_NOT_FOUND");
  });
});

describe("vào lớp, tín hiệu, thông báo", () => {
  it("vào lớp nhận bài cả lớp còn hạn, đúng một lần", async () => {
    const openOne = await assign({}, []);
    const expired = await assign({ dueAt: new Date(Date.now() - HOUR) }, []);
    const individual = await assign({ scope: "INDIVIDUAL" }, []);
    const draft = await assign({ status: "DRAFT" }, []);
    const moi = await makeStudent("moi");
    const join = () =>
      teacherTransaction(
        teacherActor(teacher),
        { write: true },
        ({ tx, workspaceId }) =>
          assignOpenAssignments({
            tx,
            workspaceId,
            classId,
            membershipId: moi.membershipId,
            reason: "JOINED",
            actorId: teacher.userId,
            requestId: ids.requestId,
          }),
      );
    const assigned = (await join()).map((row) => row.assignmentId);
    expect(assigned).toContain(openOne.assignment.id);
    for (const item of [expired, individual, draft])
      expect(assigned).not.toContain(item.assignment.id);
    expect(await join()).toEqual([]);
  });

  it("chạy thật: nhận lời mời và quay lại sau tạm nghỉ đều nhận bài", async () => {
    const { assignment } = await assign({}, []);
    const email = ids.email("loi-moi");
    const { results } = await issueClassInvitations(
      teacherActor(teacher),
      classId,
      { recipients: [{ email }] },
    );
    const invitation = await owner.invitation.findFirstOrThrow({
      where: { workspaceId: teacher.workspaceId, code: results[0]!.code! },
    });
    const user = await owner.user.create({
      data: {
        id: `it-m05-loi-moi-${suffix}`,
        name: "Học viên lời mời",
        email,
        role: "STUDENT",
        status: "ACTIVE",
        emailVerified: true,
        phoneE164: `+848${String(Date.now()).slice(-8)}`,
      },
    });
    const joined = await acceptInvitation(
      { id: user.id, role: "STUDENT", email, requestId: ids.requestId },
      invitation.id,
    );
    const sourceOf = async (membershipId: string) =>
      (
        await owner.assignmentTarget.findFirst({
          where: { assignmentId: assignment.id, membershipId },
        })
      )?.source ?? null;
    expect(await sourceOf(joined.membershipId)).toBe("JOINED");
    expect(
      await owner.outboxEvent.count({
        where: {
          type: "m05.assignment.targets-assigned",
          payload: { path: ["membershipId"], equals: joined.membershipId },
        },
      }),
    ).toBe(1);

    const back = await makeStudent("back", [
      { toStatus: "PAUSED", at: new Date(Date.now() - HOUR) },
    ]);
    expect(await sourceOf(back.membershipId)).toBeNull();
    await changeMembership(teacherActor(teacher), back.membershipId, "RETURN", {
      expectedVersion: 0,
      reason: "Học lại",
    });
    expect(await sourceOf(back.membershipId)).toBe("RETURNED");
  });

  it("tín hiệu bài riêng chỉ tới giáo viên và học viên được giao, không lộ id bài", async () => {
    const { assignment } = await assign({ scope: "INDIVIDUAL" });
    const seen: Array<{ u: string; id: string; k: string }> = [];
    const listener = listenChannels({
      channels: [REALTIME_CHANNEL],
      onNotify: (_channel, payload) => {
        const signal = JSON.parse(payload ?? "{}");
        if (signal.id === classId) seen.push(signal);
      },
    });
    const settle = (ms: number) => new Promise((r) => setTimeout(r, ms));
    try {
      for (let i = 0; i < 100 && !listener.connected(); i += 1)
        await settle(20);
      const send = (teacherOnly: boolean) =>
        teacherTransaction(teacherActor(teacher), { write: true }, ({ tx }) =>
          signalAssignment(tx, assignment.id, "assignments_changed", {
            teacherOnly,
          }),
        );
      await send(false);
      await settle(300);
      expect(seen.map((item) => item.u).sort()).toEqual(
        [teacher.userId, an.actor.id].sort(),
      );
      expect(JSON.stringify(seen)).not.toContain(assignment.id);
      seen.length = 0;
      await send(true);
      await settle(300);
      expect(seen.map((item) => item.u)).toEqual([teacher.userId]);
    } finally {
      await listener.close();
    }
  });

  it("mở thông báo kiểm lại quyền", async () => {
    const { assignment } = await assign({ scope: "INDIVIDUAL" });
    const open = async (
      actor: Parameters<typeof readNotifications>[0],
      kind: string,
    ) => {
      const row = await owner.notification.create({
        data: {
          userId: actor.id,
          workspaceId: teacher.workspaceId,
          category: "ASSIGNMENT",
          kind,
          targetType: "Assignment",
          targetId: assignment.id,
          outboxEventId: `m05-${suffix}-${randomUUID()}`,
          params: { classId, code: formatLessonCode(1) },
        },
      });
      return (await readNotifications(actor, { id: row.id })).href;
    };
    expect(await open(an.actor, "grade_returned")).toBe(
      `/hocvien/bai-tap/${assignment.id}#ket-qua`,
    );
    expect(await open(binh.actor, "assignment_published")).toBe(
      "/hocvien/bai-tap",
    );
    expect(await open(teacherActor(teacher), "submission_received")).toBe(
      `/giaovien/bai-tap/${assignment.id}?tab=bai-nop`,
    );
    expect(await open(teacherActor(other), "submission_received")).toBeNull();
  });
});
