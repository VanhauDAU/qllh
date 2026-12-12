import {
  createUpload,
  completeUpload,
  processUploadedObject,
} from "@qllh/services";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";
import { fixtureIds, activeTeacher, owner } from "../support/m01-fixtures";
import { m03Class, m03Membership, m03Student } from "../support/m03-fixtures";
import { m05Assignment, m05Attempt, m05Grade } from "../support/m05-fixtures";
import { cleanupSubmissionFixture } from "../support/m05-submissions-fixture";
import {
  saveGrade,
  saveNote,
  returnGrade,
  returnGrades,
  correctGrade,
  resolveReview,
  detachGradeFile,
} from "../../backend/services/src/m05/grading/grades";
import {
  readResults,
  changeMemberReview,
} from "../../backend/services/src/m05/grading/member";
import {
  readAttempt,
  assignmentStats,
  exportBook,
  gradebook,
} from "../../backend/services/src/m05/grading/read";
import { writeFinal } from "../../backend/services/src/m05/grading/final";
import {
  readStudentAssignment,
  listStudentAssignments,
} from "../../backend/services/src/m05/submissions/read";
import {
  writeStudentDraft,
  submitStudentAssignment,
} from "../../backend/services/src/m05/submissions/student";
import { requestSubmissionAgain } from "../../backend/services/src/m05/submissions/teacher";
const suffix = randomUUID().slice(0, 8),
  ids = fixtureIds(suffix);
let teacherId: string,
  workspaceId: string,
  classId: string,
  otherTeacherId: string,
  otherWorkspace: string;
const teacher = () => ({
  id: teacherId,
  role: "TEACHER" as const,
  requestId: ids.requestId,
});
async function member(name: string) {
  const { user, student } = await m03Student(owner, {
    workspaceId,
    suffix,
    name,
    code: "HV" + name,
  });
  const m = await m03Membership(owner, {
    workspaceId,
    classId,
    studentId: student.id,
    joinedAt: new Date(Date.now() - 86400000),
  });
  return {
    id: m.id,
    actor: { id: user.id, role: "STUDENT" as const, requestId: ids.requestId },
  };
}
let student: Awaited<ReturnType<typeof member>>, other: typeof student;
beforeAll(async () => {
  const t = await activeTeacher(suffix, "grading", `Grade-${suffix}!!`);
  teacherId = t.userId;
  workspaceId = t.workspaceId;
  const o = await activeTeacher(suffix, "grading-other", `Grade-${suffix}!!`);
  otherTeacherId = o.userId;
  otherWorkspace = o.workspaceId;
  classId = (await m03Class(owner, { workspaceId, teacherId, tag: suffix })).id;
  student = await member("301");
  other = await member("302");
});
afterAll(async () => {
  await cleanupSubmissionFixture(suffix, workspaceId);
  if (otherWorkspace) await cleanupSubmissionFixture(suffix, otherWorkspace);
});
async function task() {
  const { targets, assignment } = await m05Assignment(owner, {
    workspaceId,
    teacherId,
    classId,
    membershipIds: [student.id],
  });
  const target = targets[0]!;
  const attempt = await m05Attempt(owner, { targetId: target.id });
  return { target, attempt, id: assignment.id };
}
async function replacement(id: string) {
  const body = { membershipId: student.id };
  const opened = await writeStudentDraft(student.actor, id, {
    ...body,
    action: "open",
  });
  const draft = opened.draft!;
  const payload = { ...body, attemptId: draft.attemptId };
  const saved = await writeStudentDraft(student.actor, id, {
    ...payload,
    action: "save",
    expectedVersion: draft.version,
    text: "Bài mới",
    links: [],
  });
  return { ...payload, expectedVersion: saved.version! };
}
const fields = (score: number) => ({
  gradeId: null,
  expectedVersion: 0,
  score,
  passed: null,
  feedback: "Bản chấm " + score,
});
it("11/10, điểm chính thức 6 → nháp 9 → trả 9, quyền và whitelist học viên", async () => {
  const { target, attempt, id } = await task(),
    t = teacher();
  await expect(saveGrade(t, attempt.id, fields(11))).rejects.toMatchObject({
    code: "SCORE_OUT_OF_RANGE",
  });
  await saveNote(t, attempt.id, { expectedVersion: 0, body: "ONLY_TEACHER" });
  const first = await saveGrade(t, attempt.id, fields(6));
  await returnGrade(t, first.id, { expectedVersion: first.version });
  await requestSubmissionAgain(t, target.id, {
    reason: "Luyện lại phần phát âm",
  });
  const next = await submitStudentAssignment(
    student.actor,
    id,
    await replacement(id),
  );
  const second = await saveGrade(t, next.attemptId, fields(9));
  const query = { membershipId: student.id, assignmentId: id };
  const before = await readResults(student.actor, query);
  expect(before.results.map((g) => g.score)).toEqual(["6"]);
  expect(Object.keys(before.results[0]!).sort()).toEqual(
    "gradeId assignmentId membershipId title className attemptNumber number isOfficial mode score maxScore passed feedback changeReason returnedAt files disputes reviewUntil"
      .split(" ")
      .sort(),
  );
  for (const dto of [
    before,
    await readStudentAssignment(student.actor, id),
    await listStudentAssignments(student.actor, {}),
  ]) {
    expect(JSON.stringify(dto)).not.toMatch(
      /ONLY_TEACHER|Bản chấm 9|privateNote|graderId/,
    );
  }
  await returnGrade(t, second.id, { expectedVersion: second.version });
  expect(
    (await readResults(student.actor, query)).results.map((g) => [
      g.score,
      g.isOfficial,
    ]),
  ).toEqual([
    ["9", true],
    ["6", false],
  ]);
  expect(
    (await gradebook(t, { classId })).find((a) => a.id === id)?.targets[0]
      ?.grade?.score,
  ).toBe(9);
  await expect(
    readAttempt({ ...t, id: otherTeacherId }, attempt.id),
  ).rejects.toMatchObject({ status: 404 });
  await expect(
    readResults(other.actor, { assignmentId: id }),
  ).rejects.toMatchObject({ status: 404 });
  await expect(
    changeMemberReview(
      other.actor,
      second.id,
      { assignmentId: id, membershipId: other.id, body: "Xem lại" },
      false,
    ),
  ).rejects.toMatchObject({ status: 404 });
  const review = await changeMemberReview(
    student.actor,
    second.id,
    { ...query, body: "Xin xem lại câu 3" },
    false,
  );
  // Thông báo cho giáo viên mở đúng lần nộp bị đề nghị xem lại.
  const opened = await owner.outboxEvent.findFirstOrThrow({
    where: { payload: { path: ["disputeId"], equals: review.id } },
  });
  expect(opened.payload).toMatchObject({ attemptId: next.attemptId });
  const third = await correctGrade(t, second.id);
  await expect(
    returnGrade(t, third.id, { expectedVersion: third.version }),
  ).rejects.toMatchObject({ code: "CHANGE_REASON_REQUIRED" });
  const changed = await saveGrade(t, next.attemptId, {
    ...fields(10),
    gradeId: third.id,
    expectedVersion: third.version,
  });
  await resolveReview(
    t,
    review.id,
    {
      gradeId: third.id,
      expectedVersion: changed.version,
      changeReason: "Bổ sung điểm câu 3",
      response: "Câu 3 đúng.",
    },
    true,
  );
  expect((await readResults(student.actor, query)).results[0]?.score).toBe(
    "10",
  );
  const audit = await owner.auditEvent.findFirstOrThrow({
    where: { workspaceId, targetId: third.id, action: "m05.grade.corrected" },
  });
  expect(audit.before).toMatchObject({ score: "9", maxScore: "10" });
  expect(audit.after).toMatchObject({ score: "10", maxScore: "10" });
  expect(await assignmentStats(t, id)).toMatchObject({
    assigned: 1,
    returned: 1,
    ungraded: 0,
  });
  expect(await exportBook(t, { assignmentId: id })).toContain("10/10");
});
it("race 6–8: thay bài và trả, hai bản tự lưu, trả hàng loạt và sửa một mục ×20", async () => {
  for (let i = 0; i < 20; i++) {
    const { attempt, id } = await task(),
      t = teacher();
    const opens = await Promise.allSettled([
      saveGrade(t, attempt.id, fields(6)),
      saveGrade(t, attempt.id, fields(7)),
    ]);
    expect(
      opens.filter((r) => r.status === "rejected").map((r) => r.reason.code),
    ).toEqual(["GRADE_DRAFT_STALE"]);
    const created = opens.find((r) => r.status === "fulfilled")!.value;
    const change = await replacement(id);
    const [replaced, returned] = await Promise.allSettled([
      submitStudentAssignment(student.actor, id, change),
      returnGrade(t, created.id, { expectedVersion: created.version }),
    ]);
    if (replaced.status === "fulfilled") {
      expect(returned.status).toBe("rejected");
      expect(
        (await readResults(student.actor, { assignmentId: id })).results,
      ).toEqual([]);
    } else {
      expect(replaced.reason.details?.reason).toBe("RETURNED_NEEDS_RESUBMIT");
      expect(returned.status).toBe("fulfilled");
    }
    const a = await task(),
      b = await task();
    const [x, y] = await Promise.all([
      saveGrade(t, a.attempt.id, fields(4)),
      saveGrade(t, b.attempt.id, fields(8)),
    ]);
    const [bulk, edit] = await Promise.allSettled([
      returnGrades(t, {
        items: [x, y].map((d) => ({
          gradeId: d.id,
          expectedVersion: d.version,
        })),
      }),
      saveGrade(t, a.attempt.id, {
        ...fields(9),
        gradeId: x.id,
        expectedVersion: x.version,
      }),
    ]);
    expect(bulk.status).toBe("fulfilled");
    if (bulk.status !== "fulfilled") throw bulk.reason;
    expect(bulk.value[1]!.ok).toBe(true);
    expect(bulk.value[0]!.ok).toBe(edit.status === "rejected");
    const scores = (
      await readResults(student.actor, { assignmentId: a.id })
    ).results.map((g) => g.score);
    expect(scores).toEqual(edit.status === "fulfilled" ? [] : ["4"]);
  }
}, 180000);
it("tệp chữa qua RustFS: chặn tệp chưa sẵn sàng, gỡ bản nháp và trả đúng một lần", async () => {
  const { id, attempt } = await task(),
    t = teacher();
  const d = await saveGrade(t, attempt.id, fields(7));
  const pdf = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");
  const upload = () =>
    createUpload(t, {
      purpose: "GRADE_FILE",
      name: "批改.pdf",
      bytes: pdf.length,
      declaredMime: "application/pdf",
      context: { gradeRevisionId: d.id },
    });
  const first = await upload();
  const params = { expectedVersion: d.version };
  await expect(returnGrade(t, d.id, params)).rejects.toMatchObject({
    code: "OBJECT_NOT_READY",
  });
  const removed = await detachGradeFile(t, d.id, first.uploadId, params);
  const f = await upload();
  const response = await fetch(f.url!, {
    method: "PUT",
    headers: { "content-type": "application/pdf" },
    body: new Uint8Array(pdf),
  });
  expect(response.ok).toBe(true);
  await completeUpload(t, f.uploadId, {});
  await processUploadedObject({
    assetId: f.uploadId,
    workspaceId,
    requestId: ids.requestId,
  });
  const key = randomUUID(),
    body = { expectedVersion: removed.version };
  const receipt = await returnGrade(t, d.id, body, key);
  expect(await returnGrade(t, d.id, body, key)).toEqual(receipt);
  expect(
    (
      await readResults(student.actor, { assignmentId: id })
    ).results[0]?.files.map((file) => file.assetId),
  ).toEqual([f.uploadId]);
  await expect(
    detachGradeFile(t, d.id, f.uploadId, body),
  ).rejects.toMatchObject({ code: "GRADE_DRAFT_STALE" });
});
it("rút đề nghị, gửi lại, giữ kết quả và chặn khi hết hạn", async () => {
  const { id, attempt } = await task(),
    t = teacher(),
    draft = await saveGrade(t, attempt.id, fields(7));
  await returnGrade(t, draft.id, { expectedVersion: draft.version });
  const input = {
    assignmentId: id,
    membershipId: student.id,
    body: "Xin xem lại câu hai.",
  };
  const first = await changeMemberReview(student.actor, draft.id, input, false);
  await changeMemberReview(student.actor, first.id, input, true);
  const next = await changeMemberReview(student.actor, draft.id, input, false);
  await resolveReview(
    t,
    next.id,
    { response: "Điểm câu hai đã được tính.", currentGradeId: draft.id },
    false,
  );
  const rows = (await readResults(student.actor, input)).results;
  expect(rows[0]?.disputes.map((d) => d.status)).toEqual(["KEPT", "WITHDRAWN"]);
  const old = await task();
  const past = await m05Grade(owner, {
    attemptId: old.attempt.id,
    teacherId,
    returnedAt: new Date(Date.now() - 8 * 86400000),
  });
  await expect(
    changeMemberReview(
      student.actor,
      past.id,
      { ...input, assignmentId: old.id },
      false,
    ),
  ).rejects.toMatchObject({ code: "DISPUTE_WINDOW_CLOSED" });
});
it("lớp kết thúc vẫn chấm, tổng kết nhập tay có lịch sử", async () => {
  const { attempt } = await task(),
    t = teacher();
  await owner.classroom.update({
    where: { id: classId },
    data: { status: "COMPLETED", completedAt: new Date() },
  });
  const d = await saveGrade(t, attempt.id, fields(8));
  await returnGrade(t, d.id, { expectedVersion: d.version });
  const v = await writeFinal(
    t,
    student.id,
    {
      id: null,
      expectedVersion: 0,
      score: 85,
      maxScore: 100,
      comment: "Đọc rõ ràng.",
      passed: true,
    },
    false,
  );
  await writeFinal(
    t,
    student.id,
    { id: v.id, expectedVersion: v.version },
    true,
  );
  expect(
    (await readResults(student.actor, { membershipId: student.id })).finals[0],
  ).toMatchObject({ score: "85", comment: "Đọc rõ ràng." });
});

it("TC-G05/G08: nháp cũ không ghi lên bản đã trả hay bản sửa trùng số phiên bản", async () => {
  const { attempt } = await task(),
    t = teacher();
  const first = await saveGrade(t, attempt.id, fields(7));
  await returnGrade(t, first.id, { expectedVersion: first.version });
  const late = { ...fields(3), gradeId: first.id };
  for (const expectedVersion of [first.version, first.version + 1])
    await expect(
      saveGrade(t, attempt.id, { ...late, expectedVersion }),
    ).rejects.toMatchObject({ code: "GRADE_DRAFT_STALE" });
  await correctGrade(t, first.id);
  const correction = await owner.gradeRevision.findFirstOrThrow({
    where: { attemptId: attempt.id, number: 2 },
  });
  await expect(
    saveGrade(t, attempt.id, {
      ...late,
      expectedVersion: correction.version,
    }),
  ).rejects.toMatchObject({ code: "GRADE_DRAFT_STALE" });
  expect(
    (
      await owner.gradeRevision.findMany({
        where: { attemptId: attempt.id },
        orderBy: { number: "asc" },
      })
    ).map((row) => [row.state, Number(row.score)]),
  ).toEqual([
    ["RETURNED", 7],
    ["DRAFT", 7],
  ]);
});
it("TC-G19–G21: trả tổng kết gửi lại sau khi mất phản hồi chỉ trả một lần", async () => {
  const person = await member("tongket");
  const t = teacher(),
    content = { score: 8, maxScore: 10, comment: "Tốt.", passed: null };
  const draft = await writeFinal(
    t,
    person.id,
    { id: null, expectedVersion: 0, ...content },
    false,
  );
  const command = { id: draft.id, expectedVersion: draft.version },
    key = crypto.randomUUID();
  const done = await writeFinal(t, person.id, command, true, key);
  expect(await writeFinal(t, person.id, command, true, key)).toEqual(done);
  // Máy khác, không có khóa cũ: báo lệch chứ không tạo bản sửa.
  await expect(
    writeFinal(t, person.id, command, true, crypto.randomUUID()),
  ).rejects.toMatchObject({ code: "GRADE_DRAFT_STALE" });
  await expect(
    writeFinal(t, person.id, { ...command, ...content }, false),
  ).rejects.toMatchObject({ code: "GRADE_DRAFT_STALE" });
  expect(
    await owner.finalEvaluation.findMany({
      where: { membershipId: person.id },
      select: { number: true, state: true },
    }),
  ).toEqual([{ number: 1, state: "RETURNED" }]);
  expect(
    await owner.outboxEvent.count({
      where: {
        type: "m05.final-evaluation.returned",
        payload: { path: ["finalEvaluationId"], equals: draft.id },
      },
    }),
  ).toBe(1);
  // TC-G22: sửa bản đã trả phải có lý do.
  const next = await writeFinal(
    t,
    person.id,
    { id: done.id, expectedVersion: done.version, ...content, score: 9 },
    false,
  );
  const edit = { id: next.id, expectedVersion: next.version };
  await expect(
    writeFinal(t, person.id, edit, true, crypto.randomUUID()),
  ).rejects.toMatchObject({ code: "CHANGE_REASON_REQUIRED" });
  await writeFinal(
    t,
    person.id,
    { ...edit, changeReason: "Cộng điểm chuyên cần" },
    true,
    crypto.randomUUID(),
  );
});
