import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  cancelMemberUpload,
  completeMemberUpload,
  createMemberUpload,
  processUploadedObject,
  purgeMarkedObjects,
  serveMemberAssignmentFile,
} from "@qllh/services";
import {
  readStudentAssignment,
  listStudentAssignments,
} from "../../backend/services/src/m05/submissions/read";
import {
  submitStudentAssignment,
  writeStudentDraft,
} from "../../backend/services/src/m05/submissions/student";
import {
  cancelSubmissionAgain,
  extendSubmissionDue,
  readTargetSubmission,
  requestSubmissionAgain,
} from "../../backend/services/src/m05/submissions/teacher";
import { activeTeacher, fixtureIds, owner } from "../support/m01-fixtures";
import { m03Class, m03Membership, m03Student } from "../support/m03-fixtures";
import {
  m05Assignment,
  m05Grade,
  m05Revision,
  setAssignmentStatus,
} from "../support/m05-fixtures";

import { cleanupSubmissionFixture } from "../support/m05-submissions-fixture";

const suffix = randomUUID().slice(0, 8);
const ids = fixtureIds(suffix);
const PDF = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");
const repetitions = 20;
const hour = 3_600_000;
let context: Pick<
  Parameters<typeof m05Assignment>[1],
  "workspaceId" | "teacherId" | "classId"
>;
let student: Awaited<ReturnType<typeof member>>;
let other: Awaited<ReturnType<typeof member>>;
let paused: Awaited<ReturnType<typeof member>>;

function teacher() {
  return {
    id: context.teacherId,
    role: "TEACHER" as const,
    requestId: ids.requestId,
  };
}

async function member(
  name: string,
  history?: Parameters<typeof m03Membership>[1]["history"],
) {
  const { user, student: record } = await m03Student(owner, {
    workspaceId: context.workspaceId,
    suffix,
    name,
    code: `HV${name}`,
  });
  const membership = await m03Membership(owner, {
    workspaceId: context.workspaceId,
    classId: context.classId,
    studentId: record.id,
    joinedAt: new Date(Date.now() - 48 * hour),
    history,
  });
  return {
    actor: { id: user.id, role: "STUDENT" as const, requestId: ids.requestId },
    id: membership.id,
  };
}

const create = (options: Partial<Parameters<typeof m05Assignment>[1]> = {}) =>
  m05Assignment(owner, { ...context, membershipIds: [student.id], ...options });

async function open(id: string, who = student) {
  const result = await writeStudentDraft(who.actor, id, {
    action: "open",
    membershipId: who.id,
  });
  if (!result.draft) throw new Error("Missing draft");
  return result.draft;
}

async function draft(
  id: string,
  text = "Bài làm sau khi tự lưu",
  who = student,
) {
  const opened = await open(id, who);
  const input = {
    membershipId: who.id,
    attemptId: opened.attemptId,
    expectedVersion: opened.version,
  };
  const saved = await writeStudentDraft(who.actor, id, {
    ...input,
    action: "save",
    text,
    links: [],
  });
  if (saved.version === undefined) throw new Error("Missing draft version");
  return { ...input, expectedVersion: saved.version };
}

function ticket(id: string) {
  return createMemberUpload(student.actor, {
    purpose: "SUBMISSION_FILE",
    name: "作业.pdf",
    bytes: PDF.length,
    declaredMime: "application/pdf",
    context: { assignmentId: id, membershipId: student.id },
  });
}

async function finishUpload(upload: Awaited<ReturnType<typeof ticket>>) {
  const sent = await fetch(upload.url!, {
    method: "PUT",
    headers: { "content-type": "application/pdf" },
    body: new Uint8Array(PDF),
  });
  expect(sent.ok).toBe(true);
  await completeMemberUpload(student.actor, upload.uploadId, {});
  await expect(
    processUploadedObject({
      assetId: upload.uploadId,
      workspaceId: context.workspaceId,
      requestId: ids.requestId,
    }),
  ).resolves.toMatchObject({ status: "READY" });
}

beforeAll(async () => {
  const teacher = await activeTeacher(
    suffix,
    "submission-integration",
    `Submission-${suffix}-A!`,
  );
  const classroom = await m03Class(owner, {
    workspaceId: teacher.workspaceId,
    teacherId: teacher.userId,
    tag: suffix,
  });
  context = {
    teacherId: teacher.userId,
    workspaceId: teacher.workspaceId,
    classId: classroom.id,
  };
  student = await member("101");
  other = await member("102");
  paused = await member("103", [
    { toStatus: "PAUSED", at: new Date(Date.now() - hour) },
  ]);
});

afterAll(async () => {
  await cleanupSubmissionFixture(suffix, context?.workspaceId);
});

describe("M05-03 · PostgreSQL và RustFS", () => {
  it("lưu nháp có kiểm phiên bản, nộp với tệp thật, thay nguyên tử, ghim đề mới", async () => {
    const { assignment, targets } = await create();
    const id = assignment.id;
    const body = await draft(id, "答案\n第二行");
    await expect(
      writeStudentDraft(student.actor, id, {
        ...body,
        action: "save",
        expectedVersion: 0,
        text: "stale",
        links: [],
      }),
    ).rejects.toMatchObject({ code: "SUBMISSION_DRAFT_STALE" });
    expect(
      (await readTargetSubmission(teacher(), targets[0]!.id)).submission
        ?.attempts,
    ).toEqual([]);
    const upload = await ticket(id);
    await expect(
      submitStudentAssignment(student.actor, id, body),
    ).rejects.toMatchObject({ code: "OBJECT_NOT_READY" });
    await finishUpload(upload);
    const receipt = await submitStudentAssignment(student.actor, id, body);
    expect(receipt.late).toBe(false);
    await expect(
      serveMemberAssignmentFile(
        student.actor,
        {
          membershipId: student.id,
          assetId: upload.uploadId,
        },
        { mode: "inline", range: null },
      ),
    ).resolves.toMatchObject({ kind: "stream" });
    const nextRevision = await m05Revision(owner, {
      assignmentId: id,
      teacherId: context.teacherId,
      title: "Đề đã sửa",
    });
    const replacement = await draft(id, "Bản thay thế");
    const pending = await ticket(id);
    await expect(
      submitStudentAssignment(student.actor, id, replacement),
    ).rejects.toMatchObject({ code: "OBJECT_NOT_READY" });
    expect(
      (await readStudentAssignment(student.actor, id)).currentAttemptId,
    ).toBe(receipt.attemptId);
    await cancelMemberUpload(student.actor, pending.uploadId);
    await writeStudentDraft(student.actor, id, {
      ...replacement,
      action: "detach",
      assetId: upload.uploadId,
    });
    const changed = await submitStudentAssignment(
      student.actor,
      id,
      replacement,
    );
    expect(changed.replacedAttemptId).toBe(receipt.attemptId);
    const detail = await readStudentAssignment(student.actor, id);
    expect(
      detail.attempts.map((attempt) => [
        attempt.state,
        attempt.revisionId,
        attempt.files.length,
      ]),
    ).toEqual([
      ["SUBMITTED", nextRevision.id, 0],
      ["SUPERSEDED", assignment.currentRevisionId, 1],
    ]);
    const events = await owner.outboxEvent.findMany({
      where: {
        type: "m05.submission.submitted",
        dedupeKey: { endsWith: changed.attemptId },
      },
    });
    expect(events).toHaveLength(1);
    expect(JSON.stringify(events[0]?.payload)).not.toContain("Bản thay thế");
  });

  it("cho nộp muộn một lần, bác nộp sau hạn nếu bài không cho muộn", async () => {
    const past = new Date(Date.now() - hour);
    const allowed = (await create({ dueAt: past, allowLate: true })).assignment
      .id;
    const closed = (await create({ dueAt: past })).assignment.id;
    await expect(open(closed)).rejects.toMatchObject({
      details: { reason: "DEADLINE_PASSED" },
    });
    await expect(
      submitStudentAssignment(student.actor, allowed, await draft(allowed)),
    ).resolves.toMatchObject({ late: true });
    await expect(open(allowed)).rejects.toMatchObject({
      details: { reason: "ALREADY_SUBMITTED_LATE" },
    });
  });

  it("gia hạn nhiều học viên, trả kết quả theo Q04, yêu cầu nộp lại và hủy yêu cầu", async () => {
    const { assignment, targets } = await create({
      membershipIds: [student.id, other.id],
    });
    const id = assignment.id;
    const target = targets[0]!;
    const dueAt = new Date(Date.now() + hour).toISOString();
    await expect(
      extendSubmissionDue(teacher(), target.id, {
        assignmentId: id,
        targetIds: targets.map((item) => item.id),
        dueAt,
        reason: "Lịch học thay đổi",
      }),
    ).resolves.toMatchObject({ dueAt });
    expect((await readStudentAssignment(other.actor, id)).dueAt).toBe(dueAt);
    expect(
      await owner.assignmentDueChange.count({
        where: { assignmentId: id, kind: "INDIVIDUAL" },
      }),
    ).toBe(2);
    expect(
      (await owner.assignment.findUniqueOrThrow({ where: { id } })).dueAt,
    ).toBeNull();

    const receipt = await submitStudentAssignment(
      student.actor,
      id,
      await draft(id),
    );
    await m05Grade(owner, {
      attemptId: receipt.attemptId,
      teacherId: context.teacherId,
    });
    await expect(open(id)).rejects.toMatchObject({
      details: { reason: "RETURNED_NEEDS_RESUBMIT" },
    });
    const request = await requestSubmissionAgain(teacher(), target.id, {
      reason: "Làm lại phần 1",
      dueAt,
    });
    await expect(
      requestSubmissionAgain(teacher(), target.id, {
        reason: "Làm lại lần nữa",
      }),
    ).rejects.toMatchObject({ code: "RESUBMIT_EXISTS" });
    await cancelSubmissionAgain(teacher(), target.id, request);
    expect(
      (await readStudentAssignment(student.actor, id)).currentAttemptId,
    ).toBe(receipt.attemptId);
    await expect(
      cancelSubmissionAgain(teacher(), target.id, request),
    ).rejects.toMatchObject({ code: "RESUBMIT_NOT_OPEN" });
    const next = await requestSubmissionAgain(teacher(), target.id, {
      reason: "Làm lại phần 1",
    });
    expect(await readStudentAssignment(student.actor, id)).toMatchObject({
      dueAt: null,
      label: "RESUBMIT",
    });
    await expect(
      submitStudentAssignment(student.actor, id, await draft(id)),
    ).resolves.toMatchObject({
      resubmitRequestId: next.resubmitRequestId,
      replacedAttemptId: null,
    });
    const history = await readTargetSubmission(teacher(), target.id);
    expect(history.resubmits).toEqual([]);
    expect(
      history.submission?.attempts.map((attempt) => attempt.state),
    ).toEqual(["SUBMITTED", "RETAINED"]);
  });

  it("404 bài riêng, chặn học viên tạm nghỉ và workspace khóa", async () => {
    const { assignment, targets } = await create({
      scope: "INDIVIDUAL",
      membershipIds: [student.id, paused.id],
    });
    await expect(
      readStudentAssignment(other.actor, assignment.id),
    ).rejects.toMatchObject({ status: 404 });
    await expect(open(assignment.id, other)).rejects.toMatchObject({
      status: 404,
    });
    expect(
      (await listStudentAssignments(other.actor, { membershipId: student.id }))
        .items,
    ).toEqual([]);
    await expect(
      readStudentAssignment(paused.actor, assignment.id),
    ).resolves.toMatchObject({
      decision: { reason: "MEMBER_NOT_ACTIVE" },
    });
    await expect(open(assignment.id, paused)).rejects.toMatchObject({
      code: "MEMBER_NOT_ACTIVE",
    });
    const where = { id: context.workspaceId };
    await owner.workspace.update({ where, data: { status: "LOCKED" } });
    try {
      await expect(
        readStudentAssignment(student.actor, assignment.id),
      ).rejects.toMatchObject({ status: 404 });
      await expect(open(assignment.id)).rejects.toMatchObject({
        details: { reason: "WORKSPACE_LOCKED" },
      });
      await expect(
        extendSubmissionDue(teacher(), targets[0]!.id, {
          dueAt: new Date(Date.now() + hour).toISOString(),
        }),
      ).rejects.toMatchObject({ code: "WORKSPACE_LOCKED" });
    } finally {
      await owner.workspace.update({ where, data: { status: "ACTIVE" } });
    }
  });

  it("chặn hết quota và giấu số liệu kho khỏi học viên", async () => {
    const id = (await create()).assignment.id;
    await open(id);
    const where = { workspaceId: context.workspaceId };
    const limit = await owner.workspaceLimit.findUniqueOrThrow({ where });
    const usage = await owner.workspaceUsage.findUniqueOrThrow({ where });
    await owner.workspaceLimit.update({
      where,
      data: { storageBytes: usage.readyBytes + usage.reservedBytes },
    });
    try {
      await expect(ticket(id)).rejects.toMatchObject({
        code: "QUOTA_EXCEEDED",
        details: undefined,
      });
      expect(
        (await readStudentAssignment(student.actor, id)).attempts[0]!.files,
      ).toEqual([]);
    } finally {
      await owner.workspaceLimit.update({
        where,
        data: { storageBytes: limit.storageBytes },
      });
    }
  });
});

describe("M05 15.2 · 20 vòng mỗi tình huống", () => {
  it("1 · hai tab gửi cùng khóa idempotency", async () => {
    for (let i = 0; i < repetitions; i++) {
      const id = (await create()).assignment.id;
      const body = await draft(id);
      const options = { idempotencyKey: randomUUID() };
      const results = await Promise.all([
        submitStudentAssignment(student.actor, id, body, options),
        submitStudentAssignment(student.actor, id, body, options),
      ]);
      expect(results[0]).toEqual(results[1]);
      expect(
        (await readStudentAssignment(student.actor, id)).attempts,
      ).toHaveLength(1);
    }
  }, 120_000);

  it("2 · nộp sát hạn dùng giờ PostgreSQL cho dấu nộp", async () => {
    for (let i = 0; i < repetitions; i++) {
      const allowLate = i % 2 === 0;
      const id = (await create({ allowLate })).assignment.id;
      const body = await draft(id);
      const [at] = await owner.$queryRaw<Array<{ dueAt: Date }>>`
        UPDATE "Assignment" SET "dueAt" = clock_timestamp() + ${i % 4 === 0 ? 100 : i} * interval '1 ms'
        WHERE id = ${id} RETURNING "dueAt"`;
      try {
        const receipt = await submitStudentAssignment(student.actor, id, body);
        expect(receipt.late).toBe(
          Date.parse(receipt.submittedAt) > at!.dueAt.getTime(),
        );
        if (receipt.late) expect(allowLate).toBe(true);
      } catch (error) {
        expect(allowLate).toBe(false);
        expect(error).toMatchObject({ details: { reason: "DEADLINE_PASSED" } });
      }
    }
  }, 120_000);

  it("3 · nộp đồng thời đóng bài", async () => {
    for (let i = 0; i < repetitions; i++) {
      const id = (await create()).assignment.id;
      const body = await draft(id);
      const close = () =>
        owner.$transaction(async (tx) => {
          await tx.$queryRaw`SELECT id FROM "Assignment" WHERE id = ${id} FOR UPDATE`;
          const [time] = await tx.$queryRaw<
            Array<{ now: Date }>
          >`SELECT clock_timestamp() AS now`;
          return tx.assignment.update({
            where: { id },
            data: {
              status: "CLOSED",
              closeReason: "MANUAL",
              closedAt: time!.now,
            },
          });
        });
      const [result, closed] = await Promise.allSettled([
        submitStudentAssignment(student.actor, id, body),
        close(),
      ]);
      expect(closed.status).toBe("fulfilled");
      if (result.status === "fulfilled" && closed.status === "fulfilled")
        expect(Date.parse(result.value.submittedAt)).toBeLessThanOrEqual(
          closed.value.closedAt!.getTime(),
        );
      else if (result.status === "rejected")
        expect(result.reason).toMatchObject({
          details: { reason: "ASSIGNMENT_CLOSED" },
        });
    }
  }, 120_000);

  it("9 · yêu cầu nộp lại đồng thời thay bài", async () => {
    for (let i = 0; i < repetitions; i++) {
      const { assignment, targets } = await create();
      const id = assignment.id;
      const target = targets[0]!.id;
      const original = await submitStudentAssignment(
        student.actor,
        id,
        await draft(id, "Bản đầu"),
      );
      const replacement = await draft(id, "Bản tiếp");
      const [sent, requested] = await Promise.all([
        submitStudentAssignment(student.actor, id, replacement),
        requestSubmissionAgain(teacher(), target, {
          reason: "Kiểm tra nộp lại",
        }),
      ]);
      const data = (await readTargetSubmission(teacher(), target)).submission!;
      expect(data.currentAttemptId).toBe(sent.attemptId);
      const request = await owner.resubmitRequest.findUniqueOrThrow({
        where: { id: requested.resubmitRequestId },
      });
      if (request.status === "OPEN") {
        expect(request.previousAttemptId).toBe(sent.attemptId);
        expect(data.attempts.map((attempt) => attempt.state)).toEqual([
          "RETAINED",
          "SUPERSEDED",
        ]);
      } else {
        expect(request).toMatchObject({
          status: "FULFILLED",
          previousAttemptId: original.attemptId,
        });
        expect(data.attempts.map((attempt) => attempt.state)).toEqual([
          "SUBMITTED",
          "RETAINED",
        ]);
      }
    }
  }, 120_000);

  it("11 · xóa tệp tải dở đồng thời nộp, giải phóng quota một lần", async () => {
    const usage = () =>
      owner.workspaceUsage.findUniqueOrThrow({
        where: { workspaceId: context.workspaceId },
      });
    const baseline = await usage();
    for (let i = 0; i < repetitions; i++) {
      const id = (await create()).assignment.id;
      const body = await draft(id);
      const upload = await ticket(id);
      const [result, cancelled] = await Promise.allSettled([
        submitStudentAssignment(student.actor, id, body),
        cancelMemberUpload(student.actor, upload.uploadId),
      ]);
      expect(cancelled.status).toBe("fulfilled");
      if (result.status === "rejected")
        expect(result.reason).toMatchObject({ code: "OBJECT_NOT_READY" });
      const attempt = (await readStudentAssignment(student.actor, id))
        .attempts[0]!;
      expect(attempt.files).toEqual([]);
      expect(
        await owner.uploadReservation.findFirst({
          where: { assetId: upload.uploadId },
          select: { status: true },
        }),
      ).toEqual({ status: "RELEASED" });
      expect((await usage()).reservedBytes).toBe(baseline.reservedBytes);
    }
  }, 120_000);

  it("11 · quét tệp mồ côi đồng thời nộp, trừ dung lượng tệp đúng một lần", async () => {
    const usage = () =>
      owner.workspaceUsage.findUniqueOrThrow({
        where: { workspaceId: context.workspaceId },
      });
    const baseline = await usage();
    for (let i = 0; i < repetitions; i++) {
      const id = (await create()).assignment.id;
      const body = await draft(id);
      const upload = await ticket(id);
      await finishUpload(upload);
      const where = { id: upload.uploadId };
      // Mô phỏng tệp đã được bước đánh dấu dọn mồ côi nhận xử lý.
      await owner.mediaAsset.update({
        where,
        data: { status: "ORPHANED", deletedAt: new Date() },
      });
      const [sent, swept] = await Promise.allSettled([
        submitStudentAssignment(student.actor, id, body),
        purgeMarkedObjects(context.workspaceId, ids.requestId),
      ]);
      expect(sent).toMatchObject({
        status: "rejected",
        reason: { code: "OBJECT_NOT_READY" },
      });
      expect(swept).toMatchObject({ status: "fulfilled", value: 1 });
      expect(await purgeMarkedObjects(context.workspaceId, ids.requestId)).toBe(
        0,
      );
      expect(
        await owner.mediaAsset.findUnique({ where, select: { status: true } }),
      ).toEqual({ status: "DELETED" });
      expect((await usage()).submissionBytes).toBe(baseline.submissionBytes);
      expect(
        (await readStudentAssignment(student.actor, id)).currentAttemptId,
      ).toBeNull();
    }
  }, 120_000);

  it("đóng bài đồng bộ qua fixture như trạng thái đã công bố", async () => {
    const id = (await create()).assignment.id;
    await setAssignmentStatus(owner, id, "CLOSED");
    await expect(open(id)).rejects.toMatchObject({
      details: { reason: "ASSIGNMENT_CLOSED" },
    });
  });
});
