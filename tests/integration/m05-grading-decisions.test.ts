import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { M05_EVENTS } from "@qllh/domain";
import { activeTeacher, fixtureIds, owner } from "../support/m01-fixtures";
import { m03Class, m03Membership, m03Student } from "../support/m03-fixtures";
import {
  m05Assignment,
  m05Attempt,
  m05Grade,
  m05Resubmitted,
} from "../support/m05-fixtures";
import { cleanupSubmissionFixture } from "../support/m05-submissions-fixture";
import {
  correctGrade,
  resolveReview,
  returnGrade,
  returnGrades,
  saveGrade,
} from "../../backend/services/src/m05/grading/grades";
import { changeMemberReview } from "../../backend/services/src/m05/grading/member";
import {
  gradingQueue,
  readAttempt,
} from "../../backend/services/src/m05/grading/read";

/*
 * Audit 06, M05R-03 và M05R-04: trả hàng loạt có biên nhận từng mục, trả lời
 * đúng đề nghị xem lại đã chọn.
 */
const suffix = randomUUID().slice(0, 8),
  ids = fixtureIds(suffix);
let teacherId: string, workspaceId: string, classId: string;
let otherTeacher: Awaited<ReturnType<typeof activeTeacher>>;
const teacher = () => ({
  id: teacherId,
  role: "TEACHER" as const,
  requestId: ids.requestId,
});
let student: { id: string; name: string; actor: ReturnType<typeof actorOf> };
const actorOf = (id: string) => ({
  id,
  role: "STUDENT" as const,
  requestId: ids.requestId,
});

beforeAll(async () => {
  const t = await activeTeacher(suffix, "decide", `Grade-${suffix}!!`);
  teacherId = t.userId;
  workspaceId = t.workspaceId;
  otherTeacher = await activeTeacher(
    suffix,
    "decide-other",
    `Grade-${suffix}!!`,
  );
  classId = (await m03Class(owner, { workspaceId, teacherId, tag: suffix })).id;
  const { user, student: row } = await m03Student(owner, {
    workspaceId,
    suffix,
    name: "decide",
    code: "HVD1",
  });
  const m = await m03Membership(owner, {
    workspaceId,
    classId,
    studentId: row.id,
    joinedAt: new Date(Date.now() - 86_400_000),
  });
  student = { id: m.id, name: user.name, actor: actorOf(user.id) };
});
afterAll(async () => {
  await cleanupSubmissionFixture(suffix, workspaceId);
  if (otherTeacher)
    await cleanupSubmissionFixture(suffix, otherTeacher.workspaceId);
});

async function task() {
  const { targets, assignment } = await m05Assignment(owner, {
    workspaceId,
    teacherId,
    classId,
    membershipIds: [student.id],
  });
  const targetId = targets[0]!.id;
  return {
    id: assignment.id,
    targetId,
    attempt: await m05Attempt(owner, { targetId }),
  };
}
const fields = (score: number) => ({
  gradeId: null,
  expectedVersion: 0,
  score,
  passed: null,
  feedback: "Bản chấm " + score,
});
async function draft(score = 7) {
  const item = await task();
  const grade = await saveGrade(teacher(), item.attempt.id, fields(score));
  return { ...item, gradeId: grade.id, expectedVersion: grade.version };
}
const command = (items: { gradeId: string; expectedVersion: number }[]) => ({
  items: items.map(({ gradeId, expectedVersion }) => ({
    gradeId,
    expectedVersion,
  })),
});
const outbox = (gradeId: string, event = M05_EVENTS.gradeReturned) =>
  owner.outboxEvent.count({ where: { dedupeKey: `${event}:${gradeId}` } });
const audits = (targetId: string, action: string) =>
  owner.auditEvent.count({ where: { workspaceId, targetId, action } });
const stateOf = async (id: string) =>
  (await owner.gradeRevision.findUniqueOrThrow({ where: { id } })).state;
/**
 * Lỗi hạ tầng có thật trong transaction của một mục: dòng outbox trùng khóa làm
 * cơ sở dữ liệu từ chối, không phải lỗi nghiệp vụ. Trả về hàm gỡ lỗi.
 */
async function breakReturn(gradeId: string) {
  const row = await owner.outboxEvent.create({
    data: {
      type: "test.blocker",
      dedupeKey: `${M05_EVENTS.gradeReturned}:${gradeId}`,
      payload: {},
      publishedAt: new Date(),
    },
  });
  return () => owner.outboxEvent.delete({ where: { id: row.id } });
}

describe("M05R-03: trả hàng loạt", () => {
  it("TC-G10: mục lệch phiên bản giữa lô không cản mục khác", async () => {
    const items = [await draft(5), await draft(6), await draft(7)];
    await saveGrade(teacher(), items[1]!.attempt.id, {
      ...fields(9),
      gradeId: items[1]!.gradeId,
      expectedVersion: items[1]!.expectedVersion,
    });
    expect(await returnGrades(teacher(), command(items), randomUUID())).toEqual(
      [
        { id: items[0]!.gradeId, ok: true, reason: null },
        { id: items[1]!.gradeId, ok: false, reason: "GRADE_DRAFT_STALE" },
        { id: items[2]!.gradeId, ok: true, reason: null },
      ],
    );
    expect(await Promise.all(items.map((i) => stateOf(i.gradeId)))).toEqual([
      "RETURNED",
      "DRAFT",
      "RETURNED",
    ]);
  });

  it("TC-G11: lỗi hạ tầng sau khi mục đầu đã ghi vẫn có biên nhận, gửi lại không trả trùng", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const items = [await draft(5), await draft(6), await draft(7)];
    const repair = await breakReturn(items[1]!.gradeId);
    const key = randomUUID();
    const first = await returnGrades(teacher(), command(items), key);
    expect(first.map((r) => r.reason)).toEqual([
      null,
      "RETURN_UNCONFIRMED",
      null,
    ]);
    // Nhật ký không lộ nội dung chấm.
    expect(JSON.stringify(log.mock.calls)).not.toContain("Bản chấm");
    log.mockRestore();
    await repair();
    const retry = await returnGrades(teacher(), command(items), key);
    expect(retry.map((r) => r.ok)).toEqual([true, true, true]);
    for (const { gradeId } of items) {
      expect(await outbox(gradeId)).toBe(1);
      expect(await audits(gradeId, M05_EVENTS.gradeReturned)).toBe(1);
    }
  });

  it("hỏng liên tiếp thì dừng sớm, các mục sau chưa bị đụng tới", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const items = [];
    for (let i = 0; i < 5; i++) items.push(await draft(4 + i));
    const repairs = [];
    for (const item of items.slice(0, 3))
      repairs.push(await breakReturn(item.gradeId));
    const result = await returnGrades(teacher(), command(items), randomUUID());
    expect(result.map((r) => r.reason)).toEqual(
      items.map(() => "RETURN_UNCONFIRMED"),
    );
    expect(log).toHaveBeenCalledTimes(3);
    log.mockRestore();
    expect(await stateOf(items[4]!.gradeId)).toBe("DRAFT");
    for (const repair of repairs) await repair();
  });

  it("TC-G12: gửi lại cùng khóa và hai máy cùng trả", async () => {
    const items = [await draft(5), await draft(6)];
    const key = randomUUID();
    const [a, b] = await Promise.all([
      returnGrades(teacher(), command(items), key),
      returnGrades(teacher(), command(items), key),
    ]);
    expect([a, b].map((r) => r.map((i) => i.ok))).toEqual([
      [true, true],
      [true, true],
    ]);
    // Máy khác không có khóa cũ: nói rõ đã trả rồi.
    expect(
      (await returnGrades(teacher(), command(items), randomUUID())).map(
        (r) => r.reason,
      ),
    ).toEqual(["GRADE_ALREADY_RETURNED", "GRADE_ALREADY_RETURNED"]);
    for (const { gradeId } of items) expect(await outbox(gradeId)).toBe(1);
  });

  it("TC-G13: bản sửa thiếu lý do không trả được, hàng chờ nói rõ lý do", async () => {
    const item = await draft(6);
    await returnGrade(teacher(), item.gradeId, {
      expectedVersion: item.expectedVersion,
    });
    const next = await correctGrade(teacher(), item.gradeId);
    const row = (await gradingQueue(teacher())).find((g) => g.id === item.id)!;
    expect(row.drafts).toEqual([
      expect.objectContaining({
        id: next.id,
        name: student.name,
        score: "6",
        maxScore: "10",
        reason: "CHANGE_REASON_REQUIRED",
      }),
    ]);
    const result = await returnGrades(
      teacher(),
      command([{ gradeId: next.id, expectedVersion: next.version }]),
      randomUUID(),
    );
    expect(result[0]).toMatchObject({
      ok: false,
      reason: "CHANGE_REASON_REQUIRED",
    });
    expect(await stateOf(next.id)).toBe("DRAFT");
  });
});

describe("M05R-04: trả lời đề nghị xem lại", () => {
  /** Bài đã trả `score` điểm, học viên vừa đề nghị xem lại. */
  async function disputed(score = 6) {
    const item = await draft(score);
    await returnGrade(teacher(), item.gradeId, {
      expectedVersion: item.expectedVersion,
    });
    const dispute = await changeMemberReview(
      student.actor,
      item.gradeId,
      { assignmentId: item.id, membershipId: student.id, body: "Xin xem lại." },
      false,
    );
    return { ...item, disputeId: dispute.id };
  }
  const disputeRow = (id: string) =>
    owner.gradeDispute.findUniqueOrThrow({ where: { id } });
  async function edit(gradeId: string, attemptId: string, score: number) {
    const opened = await correctGrade(teacher(), gradeId);
    const saved = await saveGrade(teacher(), attemptId, {
      ...fields(score),
      gradeId: opened.id,
      expectedVersion: opened.version,
    });
    return { gradeId: opened.id, expectedVersion: saved.version };
  }
  const withdraw = (item: { id: string; disputeId: string }) =>
    changeMemberReview(
      student.actor,
      item.disputeId,
      { assignmentId: item.id, membershipId: student.id },
      true,
    );

  it("TC-G14: đề nghị của lần nộp 1 khi lần 2 đang hiện hành mở đúng lần 1", async () => {
    const item = await task();
    const old = await m05Grade(owner, {
      attemptId: item.attempt.id,
      teacherId,
      score: 6,
    });
    const dispute = await changeMemberReview(
      student.actor,
      old.id,
      { assignmentId: item.id, membershipId: student.id, body: "Lần 1." },
      false,
    );
    const second = await m05Resubmitted(owner, {
      targetId: item.targetId,
      teacherId,
    });
    const row = (await gradingQueue(teacher())).find((g) => g.id === item.id)!;
    expect(row.disputes).toEqual([
      {
        id: dispute.id,
        attemptId: item.attempt.id,
        attemptNumber: 1,
        name: student.name,
      },
    ]);
    const view = await readAttempt(teacher(), second.id);
    expect(view.order).toEqual([item.attempt.id, second.id]);
    expect(view.remaining).toEqual([
      { id: item.attempt.id, ungraded: false, drafts: false, disputes: true },
      { id: second.id, ungraded: true, drafts: false, disputes: false },
    ]);
  });

  it("TC-G15: sửa điểm thường không trả lời đề nghị; trả lời một đề nghị không đụng đề nghị khác", async () => {
    const item = await disputed(6);
    const normal = await edit(item.gradeId, item.attempt.id, 7);
    await returnGrade(teacher(), normal.gradeId, {
      ...normal,
      changeReason: "Cộng nhầm câu 1",
    });
    expect((await disputeRow(item.disputeId)).status).toBe("PENDING");
    const second = await changeMemberReview(
      student.actor,
      normal.gradeId,
      { assignmentId: item.id, membershipId: student.id, body: "Câu 4 nữa." },
      false,
    );
    await resolveReview(
      teacher(),
      second.id,
      { response: "Câu 4 đã tính đủ.", currentGradeId: normal.gradeId },
      false,
    );
    expect((await disputeRow(second.id)).status).toBe("KEPT");
    expect((await disputeRow(item.disputeId)).status).toBe("PENDING");
  });

  it("TC-G16: đề nghị bị rút khi đang sửa thì không công bố điểm", async () => {
    const item = await disputed();
    const next = await edit(item.gradeId, item.attempt.id, 9);
    await withdraw(item);
    const answer = {
      ...next,
      changeReason: "Tính lại câu 2",
      response: "Đã cộng điểm.",
    };
    await expect(
      resolveReview(teacher(), item.disputeId, answer, true, randomUUID()),
    ).rejects.toMatchObject({ code: "DISPUTE_NOT_PENDING", status: 409 });
    expect(await stateOf(next.gradeId)).toBe("DRAFT");
    expect(await outbox(next.gradeId, M05_EVENTS.gradeCorrected)).toBe(0);
    expect(await audits(item.disputeId, M05_EVENTS.disputeResolved)).toBe(0);
  });

  it("TC-G16: rút đề nghị đua với trả lời, chỉ một bên thắng", async () => {
    for (let i = 0; i < 10; i++) {
      const item = await disputed();
      const next = await edit(item.gradeId, item.attempt.id, 9);
      const [gone, answered] = await Promise.allSettled([
        withdraw(item),
        resolveReview(
          teacher(),
          item.disputeId,
          { ...next, changeReason: "Tính lại", response: "Đã cộng." },
          true,
        ),
      ]);
      const won = answered.status === "fulfilled";
      expect(gone.status === "fulfilled").toBe(!won);
      if (answered.status === "rejected")
        expect(answered.reason).toMatchObject({ code: "DISPUTE_NOT_PENDING" });
      expect((await disputeRow(item.disputeId)).status).toBe(
        won ? "CORRECTED" : "WITHDRAWN",
      );
      expect(await stateOf(next.gradeId)).toBe(won ? "RETURNED" : "DRAFT");
    }
  }, 60_000);

  it("TC-G17: mất phản hồi rồi gửi lại chỉ trả lời một lần", async () => {
    const item = await disputed();
    const next = await edit(item.gradeId, item.attempt.id, 9);
    const answer = {
      ...next,
      changeReason: "Tính lại câu 2",
      response: "Đã cộng điểm.",
    };
    const key = randomUUID();
    const done = await resolveReview(
      teacher(),
      item.disputeId,
      answer,
      true,
      key,
    );
    expect(
      await resolveReview(teacher(), item.disputeId, answer, true, key),
    ).toEqual(done);
    expect(await disputeRow(item.disputeId)).toMatchObject({
      status: "CORRECTED",
      resultingRevisionId: next.gradeId,
      version: 1,
    });
    expect(await audits(item.disputeId, M05_EVENTS.disputeResolved)).toBe(1);
    expect(await audits(next.gradeId, M05_EVENTS.gradeCorrected)).toBe(1);
    expect(await outbox(next.gradeId, M05_EVENTS.gradeCorrected)).toBe(1);
    // Máy khác trả lời lại: báo đã xong, không ghi đè câu trả lời.
    await expect(
      resolveReview(
        teacher(),
        item.disputeId,
        { response: "Giữ điểm.", currentGradeId: next.gradeId },
        false,
        randomUUID(),
      ),
    ).rejects.toMatchObject({ code: "DISPUTE_NOT_PENDING" });
  });

  it("giữ điểm khi máy khác vừa trả điểm mới thì phải xem lại", async () => {
    const item = await disputed(6);
    const next = await edit(item.gradeId, item.attempt.id, 9);
    await returnGrade(teacher(), next.gradeId, {
      ...next,
      changeReason: "Cộng nhầm",
    });
    await expect(
      resolveReview(
        teacher(),
        item.disputeId,
        { response: "Giữ 6 điểm.", currentGradeId: item.gradeId },
        false,
      ),
    ).rejects.toMatchObject({ code: "GRADE_DRAFT_STALE" });
    expect((await disputeRow(item.disputeId)).status).toBe("PENDING");
  });

  it("TC-G18: bản nháp của bài khác hoặc giáo viên khác bị chặn", async () => {
    const item = await disputed();
    const other = await disputed();
    const foreign = await edit(other.gradeId, other.attempt.id, 10);
    const answer = {
      ...foreign,
      changeReason: "Nhầm bài",
      response: "Nhầm bài.",
    };
    await expect(
      resolveReview(teacher(), item.disputeId, answer, true),
    ).rejects.toMatchObject({ code: "GRADE_DRAFT_STALE" });
    await expect(
      resolveReview(
        { ...teacher(), id: otherTeacher.userId },
        item.disputeId,
        { response: "Giữ.", currentGradeId: item.gradeId },
        false,
      ),
    ).rejects.toMatchObject({ code: "DISPUTE_NOT_FOUND", status: 404 });
    expect((await disputeRow(item.disputeId)).status).toBe("PENDING");
    expect(await stateOf(foreign.gradeId)).toBe("DRAFT");
  });
});

it("M05R-07: không mở bản chấm đầu tiên cho lần nộp đã bị thay", async () => {
  const item = await task();
  const second = await m05Attempt(owner, { targetId: item.targetId });
  await expect(
    saveGrade(teacher(), item.attempt.id, fields(5)),
  ).rejects.toMatchObject({ code: "GRADE_DRAFT_STALE" });
  expect(
    await owner.gradeRevision.count({ where: { attemptId: item.attempt.id } }),
  ).toBe(0);
  await saveGrade(teacher(), second.id, fields(8));
});
