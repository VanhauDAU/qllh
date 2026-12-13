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
import {
  listStudentAssignments,
  readStudentAssignment,
} from "../../backend/services/src/m05/submissions/read";
import {
  submitStudentAssignment,
  writeStudentDraft,
} from "../../backend/services/src/m05/submissions/student";
import {
  correctGrade,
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

async function submit(id: string, includeEssay = false, choice = "TRUE") {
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
      "q-true": { choices: [choice] },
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

describe("M05 configured quiz attempts", () => {
  it("retains counted attempts, keeps the highest result, and withholds explanations until closing", async () => {
    const { id, saved } = await draft({
      returnMode: "AUTO",
      groups: [],
      questions: [
        {
          ...closedQuestion,
          explanation: {
            text: "INTERNAL_HINT",
            answers: [{ target: "TRUE", text: "Giải thích cho đáp án đúng" }],
          },
        },
      ],
      assessment: {
        attempts: 2,
        result: "HIGHEST",
        layout: "ONE",
        minutes: null,
        shuffleQuestions: true,
        shuffleOptions: true,
        trackTabSwitches: true,
      },
    });
    const publication = await publishAssignment(teacher, id, {
      expectedVersion: saved.version,
      draftToken: saved.draftToken,
    });
    const first = await submit(id);
    for (const state of ["todo", "submitted"] as const) {
      const page = await listStudentAssignments(member.actor, {
        membershipId: member.membershipId,
        state,
      });
      expect(page.items.find((item) => item.assignmentId === id)).toMatchObject(
        {
          label: "SUBMITTED",
          quizRetry: { remaining: 1, until: null },
        },
      );
    }
    const opened = await writeStudentDraft(member.actor, id, {
      action: "open",
      membershipId: member.membershipId,
    });
    await writeStudentDraft(member.actor, id, {
      action: "tabHidden",
      membershipId: member.membershipId,
      attemptId: opened.draft!.attemptId,
    });
    const second = await submit(id, false, "FALSE");
    for (const { attemptId } of [first, second]) {
      const event = await owner.outboxEvent.findFirstOrThrow({
        where: { dedupeKey: `${M05_EVENTS.submissionSubmitted}:${attemptId}` },
      });
      await m05NotificationsForOutbox(event);
    }
    expect(
      await owner.submissionAttempt.findUnique({
        where: { id: first.attemptId },
      }),
    ).toMatchObject({ state: "RETAINED" });
    expect(
      await owner.submissionAttempt.findUnique({
        where: { id: second.attemptId },
      }),
    ).toMatchObject({ quizTabSwitches: 1 });
    const detail = await readStudentAssignment(member.actor, id);
    expect(detail.quizRun?.submitted).toBe(2);
    expect(
      (
        await listStudentAssignments(member.actor, { state: "todo" })
      ).items.some((item) => item.assignmentId === id),
    ).toBe(false);
    expect(JSON.stringify(detail)).not.toContain("INTERNAL_HINT");
    expect(detail.decision).toMatchObject({
      allowed: false,
      reason: "QUIZ_ATTEMPT_LIMIT",
    });
    const expected = await owner.gradeRevision.findFirstOrThrow({
      where: { attemptId: first.attemptId, state: "RETURNED" },
    });
    const target = await owner.assignmentTarget.findFirstOrThrow({
      where: { assignmentId: id, membershipId: member.membershipId },
    });
    const [official] = await owner.$queryRaw<
      Array<{ id: string }>
    >`SELECT m05_official_grade_id(${target.id}) AS id`;
    expect(official?.id).toBe(expected.id);
    await closeAssignment(teacher, id, {
      expectedVersion: publication.version,
    });
    const reviewed = await readStudentAssignment(member.actor, id);
    expect(
      reviewed.quizReviews?.[first.attemptId]?.explanations["q-true"]?.text,
    ).toBe("INTERNAL_HINT");
  });

  it("reveals per-question results after grading and answers once attempts run out", async () => {
    const quiz: Quiz = {
      returnMode: "AUTO",
      reveal: { marks: "RETURNED", answers: "FINISHED" },
      groups: [],
      questions: [
        {
          ...closedQuestion,
          explanation: { text: "REVEAL_HINT", answers: [] },
        },
      ],
      assessment: {
        attempts: 2,
        result: "HIGHEST",
        layout: "ALL",
        minutes: null,
        shuffleQuestions: false,
        shuffleOptions: false,
        trackTabSwitches: false,
      },
    };
    const { id, saved } = await draft(quiz);
    await publishAssignment(teacher, id, {
      expectedVersion: saved.version,
      draftToken: saved.draftToken,
    });
    const grade = async (attemptId: string) =>
      m05NotificationsForOutbox(
        await owner.outboxEvent.findFirstOrThrow({
          where: {
            dedupeKey: `${M05_EVENTS.submissionSubmitted}:${attemptId}`,
          },
        }),
      );
    const first = await submit(id, false, "FALSE");
    await grade(first.attemptId);
    const once = await readStudentAssignment(member.actor, id);
    const current = once.revisions.find(({ isCurrent }) => isCurrent)!;
    expect(once.quizzes?.[current.revisionId]?.reveal).toEqual(quiz.reveal);
    expect(once.quizReviews?.[first.attemptId]).toEqual({
      keys: {},
      explanations: {},
      marks: { "q-true": { points: 0, feedback: "" } },
    });
    expect(JSON.stringify(once)).not.toContain("REVEAL_HINT");

    const second = await submit(id);
    await grade(second.attemptId);
    const done = await readStudentAssignment(member.actor, id);
    for (const { attemptId } of [first, second]) {
      expect(done.quizReviews?.[attemptId]?.keys["q-true"]?.choices).toEqual([
        "TRUE",
      ]);
      expect(done.quizReviews?.[attemptId]?.explanations["q-true"]?.text).toBe(
        "REVEAL_HINT",
      );
    }
    expect(done.quizReviews?.[second.attemptId]?.marks["q-true"]?.points).toBe(
      125,
    );
  });

  it("keeps answers hidden when the teacher never reveals them", async () => {
    const { id, saved } = await draft({
      returnMode: "AUTO",
      reveal: { marks: "RETURNED", answers: "NEVER" },
      groups: [],
      questions: [closedQuestion],
    });
    const release = await publishAssignment(teacher, id, {
      expectedVersion: saved.version,
      draftToken: saved.draftToken,
    });
    const { attemptId } = await submit(id);
    await m05NotificationsForOutbox(
      await owner.outboxEvent.findFirstOrThrow({
        where: { dedupeKey: `${M05_EVENTS.submissionSubmitted}:${attemptId}` },
      }),
    );
    await closeAssignment(teacher, id, { expectedVersion: release.version });
    const review = (await readStudentAssignment(member.actor, id))
      .quizReviews?.[attemptId];
    expect(review?.keys).toEqual({});
    expect(review?.marks["q-true"]?.points).toBe(125);
  });

  it("requires opening a timed attempt, rejects writes after expiry and scores the last saved response", async () => {
    const { id, saved } = await draft({
      returnMode: "TEACHER",
      groups: [],
      questions: [closedQuestion],
      assessment: {
        attempts: 1,
        result: "LAST",
        layout: "ALL",
        minutes: 1,
        shuffleQuestions: false,
        shuffleOptions: false,
        trackTabSwitches: false,
      },
    });
    await publishAssignment(teacher, id, {
      expectedVersion: saved.version,
      draftToken: saved.draftToken,
    });
    const initial = await readStudentAssignment(member.actor, id);
    expect(initial.quizRun).toMatchObject({ expiresAt: null });
    expect(initial.quizScoring).toEqual({
      maxScore: "1.25",
      result: "LAST",
      returnMode: "TEACHER",
    });
    expect(JSON.stringify(initial.quizzes)).not.toContain(
      closedQuestion.prompt,
    );
    const opened = await writeStudentDraft(member.actor, id, {
      action: "open",
      membershipId: member.membershipId,
    });
    const attempt = opened.draft!;
    const payload = {
      attemptId: attempt.attemptId,
      revisionId: attempt.revisionId,
      membershipId: member.membershipId,
      expectedVersion: attempt.version,
      text: "",
      links: [],
      quizAnswers: { "q-true": { choices: ["TRUE"] } },
    };
    const savedAnswer = await writeStudentDraft(member.actor, id, {
      ...payload,
      action: "save",
    });
    await owner.submissionAttempt.update({
      where: { id: attempt.attemptId },
      data: { createdAt: new Date(Date.now() - 120_000) },
    });
    await expect(
      writeStudentDraft(member.actor, id, {
        ...payload,
        expectedVersion: savedAnswer.version,
        action: "save",
        quizAnswers: { "q-true": { choices: ["FALSE"] } },
      }),
    ).rejects.toMatchObject({ details: { reason: "QUIZ_TIME_EXPIRED" } });
    await submitStudentAssignment(member.actor, id, {
      ...payload,
      expectedVersion: savedAnswer.version,
    });
    expect(
      await owner.submissionAttempt.findUnique({
        where: { id: attempt.attemptId },
      }),
    ).toMatchObject({ quizAutoScores: { "q-true": 125 } });
  });
});

it("allows standalone shuffle, tab tracking, and fullscreen with ordinary M05 replacement rules", async () => {
  const { id, saved } = await draft({
    returnMode: "TEACHER",
    groups: [],
    questions: [closedQuestion],
    assessment: {
      attempts: null,
      result: "LAST",
      layout: "ONE",
      minutes: null,
      shuffleQuestions: true,
      shuffleOptions: true,
      trackTabSwitches: true,
      fullscreen: true,
    },
  });
  await publishAssignment(teacher, id, {
    expectedVersion: saved.version,
    draftToken: saved.draftToken,
  });
  const first = await submit(id);
  const detail = await readStudentAssignment(member.actor, id);
  expect(detail.quizRun?.settings).toMatchObject({
    attempts: null,
    shuffleOptions: true,
    fullscreen: true,
  });
  expect(detail.decision).toMatchObject({ allowed: true, replaces: true });
  const second = await submit(id, false, "FALSE");
  expect(second.replacedAttemptId).toBe(first.attemptId);
  expect(
    await owner.submissionAttempt.findUnique({
      where: { id: first.attemptId },
    }),
  ).toMatchObject({ state: "SUPERSEDED" });

  const grade = await saveGrade(teacher, second.attemptId, {
    gradeId: null,
    expectedVersion: 0,
    score: null,
    passed: null,
    feedback: "",
  });
  await returnGrade(teacher, grade.id, { expectedVersion: grade.version });
  await expect(
    writeStudentDraft(member.actor, id, {
      action: "open",
      membershipId: member.membershipId,
    }),
  ).rejects.toMatchObject({ details: { reason: "RETURNED_NEEDS_RESUBMIT" } });
});

it("saves changed quiz points before a reason is entered and applies one reason to the correction", async () => {
  const { id, saved } = await draft({
    returnMode: "TEACHER",
    groups: [],
    questions: [closedQuestion],
  });
  await publishAssignment(teacher, id, {
    expectedVersion: saved.version,
    draftToken: saved.draftToken,
  });
  const { attemptId } = await submit(id);
  const save = (
    gradeId: string | null,
    expectedVersion: number,
    points: number,
    reason = "",
  ) =>
    saveGrade(teacher, attemptId, {
      gradeId,
      expectedVersion,
      score: null,
      passed: null,
      feedback: "",
      quizMarks: { "q-true": { points, feedback: "", reason } },
    });

  const first = await save(null, 0, 100);
  await expect(
    returnGrade(teacher, first.id, { expectedVersion: first.version }),
  ).rejects.toMatchObject({ code: "CHANGE_REASON_REQUIRED" });
  const justified = await save(
    first.id,
    first.version,
    100,
    "Đối chiếu bài làm lần đầu.",
  );
  await returnGrade(teacher, first.id, { expectedVersion: justified.version });

  const correction = await correctGrade(teacher, first.id);
  const edited = await save(correction.id, correction.version, 75);
  const target = await owner.assignmentTarget.findFirstOrThrow({
    where: { assignmentId: id, membershipId: member.membershipId },
  });
  const official = async () =>
    (
      await owner.$queryRaw<
        Array<{ id: string }>
      >`SELECT m05_official_grade_id(${target.id}) AS id`
    )[0]?.id;
  expect(await official()).toBe(first.id);
  await expect(
    returnGrade(teacher, edited.id, { expectedVersion: edited.version }),
  ).rejects.toMatchObject({ code: "CHANGE_REASON_REQUIRED" });
  await returnGrade(teacher, edited.id, {
    expectedVersion: edited.version,
    changeReason: "Sửa điểm sau khi đối chiếu lại.",
  });
  expect(await official()).toBe(edited.id);
  expect(
    (
      await owner.gradeRevision.findUniqueOrThrow({ where: { id: first.id } })
    ).score?.toString(),
  ).toBe("1");
  expect(
    (
      await owner.gradeRevision.findUniqueOrThrow({ where: { id: edited.id } })
    ).score?.toString(),
  ).toBe("0.75");
});
