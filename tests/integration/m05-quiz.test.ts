import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { M05_EVENTS, type Quiz, type QuizQuestion } from "@qllh/domain";
import {
  closeAssignment,
  createAssignment,
  getAssignmentEditor,
  m05NotificationsForOutbox,
  publishAssignment,
  runM05ScheduledPublish,
  saveAssignmentDraft,
  scheduleAssignment,
} from "@qllh/services";
import { readStudentAssignment } from "../../backend/services/src/m05/submissions/read";
import {
  submitStudentAssignment,
  writeStudentDraft,
} from "../../backend/services/src/m05/submissions/student";
import {
  returnGrade,
  saveGrade,
} from "../../backend/services/src/m05/grading/grades";
import {
  activeTeacher,
  cleanupFixtures,
  fixtureIds,
  owner,
} from "../support/m01-fixtures";
import { m03Class, m03Membership, m03Student } from "../support/m03-fixtures";

const suffix = randomUUID().slice(0, 8);
const ids = fixtureIds(suffix);
let workspaceId: string;
let classId: string;
let teacher: { id: string; role: "TEACHER"; requestId: string };
let member: Awaited<ReturnType<typeof student>>;
let peer: Awaited<ReturnType<typeof student>>;
const closedQuestion: QuizQuestion = {
  id: "q-true",
  kind: "TRUE_FALSE",
  prompt: "Lan có ba cây.",
  points: 125,
  groupId: null,
  choices: [],
  slots: [],
  media: [],
  key: { choices: ["TRUE"], accepted: {}, caseSensitive: true },
};
const essay: QuizQuestion = {
  ...closedQuestion,
  id: "q-essay",
  kind: "ESSAY",
  prompt: "Giải thích.",
  points: 275,
  key: null,
};

async function student(tag: string) {
  const { user, student } = await m03Student(owner, {
    workspaceId,
    suffix,
    name: tag,
    code: `HV${tag}`,
  });
  const membership = await m03Membership(owner, {
    workspaceId,
    classId,
    studentId: student.id,
    joinedAt: new Date(Date.now() - 86_400_000),
  });
  return {
    actor: { id: user.id, role: "STUDENT" as const, requestId: ids.requestId },
    membershipId: membership.id,
  };
}

async function draft(quiz: Quiz) {
  const { id } = await createAssignment(teacher, { classId });
  const editor = await getAssignmentEditor(teacher, id);
  const value = {
    ...editor.content,
    ...editor.settings,
    quiz,
    title: "Bài tập tương tác",
    body: "",
    allowedForms: [],
    attachments: [],
    expectedVersion: editor.version,
    draftToken: editor.draftToken,
  };
  const saved = await saveAssignmentDraft(teacher, id, value);
  return { id, value, saved };
}

async function submit(id: string, includeEssay = false) {
  const opened = await writeStudentDraft(member.actor, id, {
    ...member,
    action: "open",
  });
  const attempt = opened.draft!;
  const command = {
    membershipId: member.membershipId,
    attemptId: attempt.attemptId,
    revisionId: attempt.revisionId,
    expectedVersion: attempt.version,
  };
  const saved = await writeStudentDraft(member.actor, id, {
    ...command,
    action: "save",
    text: "",
    links: [],
    quizAnswers: {
      "q-true": { choices: ["TRUE"] },
      ...(includeEssay ? { "q-essay": { text: "Em giải thích." } } : {}),
    },
  });
  const body = { ...command, expectedVersion: saved.version };
  const key = randomUUID();
  const receipt = await submitStudentAssignment(member.actor, id, body, {
    idempotencyKey: key,
  });
  expect(
    await submitStudentAssignment(member.actor, id, body, {
      idempotencyKey: key,
    }),
  ).toEqual(receipt);
  return receipt;
}

beforeAll(async () => {
  const account = await activeTeacher(
    suffix,
    "quiz-integration",
    `Quiz-${suffix}-A!`,
  );
  workspaceId = account.workspaceId;
  teacher = { id: account.userId, role: "TEACHER", requestId: ids.requestId };
  classId = (
    await m03Class(owner, { workspaceId, teacherId: teacher.id, tag: suffix })
  ).id;
  member = await student("901");
  peer = await student("902");
});
afterAll(async () => {
  await cleanupFixtures(suffix);
});

describe("M05 interactive assignment", () => {
  it("returns an automatic score once and gates review until all targets finish", async () => {
    const { id, saved } = await draft({
      returnMode: "AUTO",
      groups: [],
      questions: [closedQuestion],
    });
    const release = await publishAssignment(teacher, id, {
      expectedVersion: saved.version,
      draftToken: saved.draftToken,
    });
    const { attemptId } = await submit(id);
    const event = await owner.outboxEvent.findFirstOrThrow({
      where: { dedupeKey: `${M05_EVENTS.submissionSubmitted}:${attemptId}` },
    });
    await m05NotificationsForOutbox(event);
    await m05NotificationsForOutbox(event);
    const grades = await owner.gradeRevision.findMany({ where: { attemptId } });
    expect(grades).toHaveLength(1);
    expect(grades[0]).toMatchObject({
      state: "RETURNED",
      returnSource: "SYSTEM",
      graderId: null,
    });
    expect(grades[0]!.score?.toString()).toBe("1.25");
    const before = await readStudentAssignment(member.actor, id);
    expect(before.decision).toMatchObject({
      allowed: false,
      reason: "RETURNED_NEEDS_RESUBMIT",
    });
    expect(before.quizReviews?.[attemptId]).toBeUndefined();
    expect(JSON.stringify(before.quizzes)).not.toContain('"key"');
    expect((await readStudentAssignment(peer.actor, id)).quizReviews).toEqual(
      {},
    );
    await closeAssignment(teacher, id, { expectedVersion: release.version });
    const after = await readStudentAssignment(member.actor, id);
    expect(after.quizReviews?.[attemptId]?.keys["q-true"]?.choices).toEqual([
      "TRUE",
    ]);
    expect(after.quizReviews?.[attemptId]?.marks["q-true"]?.points).toBe(125);
  });

  it("pins scheduled questions and combines manual grading with automatic points", async () => {
    const { id, saved, value } = await draft({
      returnMode: "AUTO",
      groups: [],
      questions: [closedQuestion, essay],
    });
    const at = new Date(Date.now() + 1_800);
    const schedule = await scheduleAssignment(teacher, id, {
      expectedVersion: saved.version,
      draftToken: saved.draftToken,
      releaseId: null,
      publishAt: at.toISOString(),
    });
    await saveAssignmentDraft(teacher, id, {
      ...value,
      expectedVersion: schedule.version,
      draftToken: saved.draftToken,
      quiz: {
        returnMode: "TEACHER",
        groups: [],
        questions: [{ ...closedQuestion, points: 500 }],
      },
    });
    await expect(readStudentAssignment(member.actor, id)).rejects.toMatchObject(
      { code: "ASSIGNMENT_NOT_FOUND" },
    );
    await new Promise((resolve) =>
      setTimeout(resolve, Math.max(0, at.getTime() - Date.now()) + 30),
    );
    await runM05ScheduledPublish(ids.requestId);
    const current = await readStudentAssignment(member.actor, id);
    expect(Object.values(current.quizzes!)[0]?.questions).toHaveLength(2);
    const { attemptId } = await submit(id, true);
    const event = await owner.outboxEvent.findFirstOrThrow({
      where: { dedupeKey: `${M05_EVENTS.submissionSubmitted}:${attemptId}` },
    });
    await m05NotificationsForOutbox(event);
    expect(await owner.gradeRevision.count({ where: { attemptId } })).toBe(0);
    const grade = await saveGrade(teacher, attemptId, {
      gradeId: null,
      expectedVersion: 0,
      score: null,
      passed: null,
      feedback: "",
      quizMarks: { "q-essay": { points: 250, feedback: "Tốt", reason: "" } },
    });
    await returnGrade(teacher, grade.id, { expectedVersion: grade.version });
    expect(
      (
        await owner.gradeRevision.findUniqueOrThrow({ where: { id: grade.id } })
      ).score?.toString(),
    ).toBe("3.75");
  });
});
