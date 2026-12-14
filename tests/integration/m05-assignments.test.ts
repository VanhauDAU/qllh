import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { tenantTransaction } from "@qllh/database";
import { DomainError, type AssignmentDraftInput } from "@qllh/domain";
import {
  addAssignmentTargets,
  archiveClass,
  assignmentTodos,
  changeAssignmentDue,
  changeMembership,
  closeAssignment,
  completeClass,
  copyAssignment,
  createAssignment,
  deleteAssignment,
  discardAssignmentRevision,
  ensureAssignmentFolder,
  getAssignment,
  getAssignmentEditor,
  getDocument,
  listAssignableMembers,
  listAssignments,
  listAssignmentTrash,
  listAssignmentTargets,
  lockMemberAssignment,
  memberAssignments,
  memberResults,
  memberTransaction,
  openMemberDraft,
  openMemberDispute,
  provisionTeacher,
  publishAssignment,
  removeVersion,
  reopenAssignment,
  reviseAssignment,
  revokeAssignmentTarget,
  runM05ScheduledPublish,
  saveAssignmentDraft,
  scheduleAssignment,
  shareImpact,
  studentReadTransaction,
  trashAssignment,
  trashDocument,
  unscheduleAssignment,
  updateAssignmentSettings,
  withdrawAssignment,
  withM05Errors,
} from "@qllh/services";
import { readAttempt } from "../../backend/services/src/m05/grading/read";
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
import { m04Document, m04Share } from "../support/m04-fixtures";
import {
  m05Asset,
  m05Assignment,
  m05Attempt,
  m05Grade,
  m05Resubmit,
} from "../support/m05-fixtures";

/* M05-02: soạn, giao, quản lý bài tập qua service và RLS thật. */
const suffix = randomUUID().slice(0, 8);
const ids = fixtureIds(suffix);
const HOUR = 3_600_000;
const later = (hours = 24) => new Date(Date.now() + hours * HOUR);
let seq = 0;

type Teacher = { userId: string; workspaceId: string };
let teacher: Teacher;
let other: Teacher;
/** Mỗi test một lớp riêng để số học viên không lẫn nhau. */
let classId: string;

const actor = (t: Teacher = teacher) => ({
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
      phoneE164: `+848${String(Date.now()).slice(-6)}${String(seq++).padStart(2, "0")}`,
      workspaceName: `Soạn ${name} ${suffix}`,
      workspaceSlug: `soan-${name}-${suffix}`,
    },
  );
}

async function makeStudent(
  name: string,
  history?: Parameters<typeof m03Membership>[1]["history"],
  inClass = classId,
) {
  const n = ++seq;
  const { user, student } = await m03Student(owner, {
    workspaceId: teacher.workspaceId,
    suffix,
    name: `${name}${n}`,
    code: `HV8${String(n).padStart(3, "0")}`,
  });
  const membership = await m03Membership(owner, {
    workspaceId: teacher.workspaceId,
    classId: inClass,
    studentId: student.id,
    joinedAt: new Date(Date.now() - 48 * HOUR),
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

const makeClass = async (tag = `${suffix}${++seq}`) =>
  (
    await m03Class(owner, {
      workspaceId: teacher.workspaceId,
      teacherId: teacher.userId,
      tag,
    })
  ).id;

const document = (input: Partial<Parameters<typeof m04Document>[1]> = {}) =>
  m04Document(owner, {
    workspaceId: teacher.workspaceId,
    teacherId: teacher.userId,
    ...input,
  });

const content = {
  title: "Viết đoạn văn",
  body: "Viết 100 chữ.",
  links: [],
  attachments: [] as Array<{ versionId: string; caption: string }>,
  gradeMode: "NUMERIC" as const,
  maxScore: 10,
};
const settings = {
  kind: "WRITING" as const,
  scope: "CLASS" as const,
  membershipIds: [] as string[],
  lessonId: null,
  allowedForms: ["TEXT" as const],
  dueAt: null as Date | null,
  allowLate: false,
  notifyOnPublish: true,
};
type Draft = Partial<Omit<AssignmentDraftInput, "expectedVersion">>;

/** Bài nháp đã điền đủ; trả phiên bản hiện tại. */
async function draft(patch: Draft = {}) {
  const { id } = await createAssignment(actor(), { classId });
  const saved = await saveAssignmentDraft(actor(), id, {
    expectedVersion: 0,
    ...content,
    ...settings,
    ...patch,
  });
  return { id, version: saved.version };
}

/** Tự lưu bản sửa của bài đã công bố, đúng như trình soạn gửi. */
async function revise(id: string, patch: Partial<typeof content> = {}) {
  const editor = await getAssignmentEditor(actor(), id);
  return saveAssignmentDraft(actor(), id, {
    expectedVersion: editor.version,
    draftToken: editor.draftToken,
    ...content,
    ...patch,
  });
}

async function published(patch: Draft = {}) {
  const row = await draft(patch);
  const done = await publishAssignment(actor(), row.id, {
    expectedVersion: row.version,
  });
  return { id: row.id, version: done.version };
}

async function rejects(work: Promise<unknown>) {
  try {
    await work;
  } catch (error) {
    return error as {
      code?: string;
      details?: Record<string, unknown>;
      message: string;
    };
  }
  throw new Error("expected rejection");
}

const events = (type: string, assignmentId: string) =>
  owner.outboxEvent.findMany({
    where: {
      type,
      payload: { path: ["assignmentId"], equals: assignmentId },
    },
    orderBy: { occurredAt: "asc" },
  });

const targetOf = (assignmentId: string, membershipId: string) =>
  owner.assignmentTarget.findFirstOrThrow({
    where: { assignmentId, membershipId },
  });

const visibleTo = async (student: Awaited<ReturnType<typeof makeStudent>>) =>
  (
    await studentReadTransaction(student.actor, (tx) =>
      memberAssignments(tx, student.membershipId),
    )
  ).map((row) => row.assignmentId);

beforeAll(async () => {
  teacher = await makeTeacher("gv");
  other = await makeTeacher("khac");
});
beforeEach(async () => {
  classId = await makeClass();
});
afterAll(() => cleanupFixtures(suffix));

describe("soạn đề", () => {
  it("tạo nháp, tự lưu theo phiên bản, hai tab không ghi đè nhau", async () => {
    const key = randomUUID();
    const first = await createAssignment(
      actor(),
      { classId },
      { idempotencyKey: key },
    );
    expect(
      await createAssignment(actor(), { classId }, { idempotencyKey: key }),
    ).toEqual(first);
    expect(first.code).toMatch(/^BT\d{3,}$/);

    const doc = await document();
    const link = { url: "https://example.com/bai", label: "Bài đọc" };
    await saveAssignmentDraft(actor(), first.id, {
      expectedVersion: 0,
      ...content,
      ...settings,
      links: [link],
      attachments: [{ versionId: doc.version.id, caption: "Đọc trước" }],
    });
    const stale = await rejects(
      saveAssignmentDraft(actor(), first.id, {
        expectedVersion: 0,
        ...content,
        ...settings,
        title: "Ghi đè",
      }),
    );
    expect(stale).toMatchObject({
      code: "ASSIGNMENT_DRAFT_STALE",
      details: { currentVersion: 1 },
    });
    const editor = await getAssignmentEditor(actor(), first.id);
    expect(editor).toMatchObject({
      stage: "DRAFT",
      version: 1,
      revising: false,
      content: { title: content.title, links: [link], maxScore: 10 },
    });
    expect(editor.files).toMatchObject([
      { versionId: doc.version.id, caption: "Đọc trước", fileState: "READY" },
    ]);
    // Bỏ tệp khỏi đề không đụng tài liệu trong kho.
    await saveAssignmentDraft(actor(), first.id, {
      expectedVersion: 1,
      ...content,
      ...settings,
    });
    expect((await getAssignmentEditor(actor(), first.id)).files).toEqual([]);
  });

  it("chặn tệp của workspace khác, quá số tệp và lớp đã kết thúc", async () => {
    const row = await draft();
    const foreign = await m04Document(owner, {
      workspaceId: other.workspaceId,
      teacherId: other.userId,
    });
    const save = (attachments: typeof content.attachments) =>
      saveAssignmentDraft(actor(), row.id, {
        expectedVersion: row.version,
        ...content,
        ...settings,
        attachments,
      });
    expect(
      await rejects(save([{ versionId: foreign.version.id, caption: "" }])),
    ).toMatchObject({ code: "VALIDATION_ERROR" });
    const docs = [await document(), await document({ group: "VIDEO" })];
    // Một tệp vượt giới hạn mỗi tệp của đề bài.
    await owner.documentVersion.update({
      where: { id: docs[1]!.version.id },
      data: { bytes: 600n * 1024n * 1024n },
    });
    expect(
      await rejects(
        save(docs.map((doc) => ({ versionId: doc.version.id, caption: "" }))),
      ),
    ).toMatchObject({
      code: "ASSIGNMENT_FILE_LIMIT",
      details: { kind: "FILE_BYTES" },
    });
    expect(
      await rejects(getAssignmentEditor(actor(other), row.id)),
    ).toMatchObject({ code: "ASSIGNMENT_NOT_FOUND" });
    await owner.classroom.update({
      where: { id: classId },
      data: { status: "COMPLETED", completedAt: new Date() },
    });
    expect(await rejects(save([]))).toMatchObject({
      code: "CLASS_STATE_INVALID",
    });
    expect(await rejects(createAssignment(actor(), { classId }))).toMatchObject(
      { code: "CLASS_STATE_INVALID" },
    );
  });

  it("nhân bản sang lớp khác, bỏ tệp đã vào thùng rác và xóa bản nháp qua Thùng rác", async () => {
    const kept = await document();
    const gone = await document();
    const source = await draft({
      kind: "READING",
      dueAt: later(),
      attachments: [
        { versionId: gone.version.id, caption: "" },
        { versionId: kept.version.id, caption: "Giữ" },
      ],
    });
    // Đề nháp không giữ tài liệu: giáo viên vẫn bỏ được khỏi kho.
    await trashDocument(actor(), gone.document.id);
    expect(
      (await getAssignmentEditor(actor(), source.id)).files.map(
        (file) => file.fileState,
      ),
    ).toEqual(["TRASHED", "READY"]);
    const target = await makeClass();
    const copy = await copyAssignment(actor(), source.id, { classId: target });
    expect(copy.skippedFiles).toBe(1);
    const editor = await getAssignmentEditor(actor(), copy.id);
    expect(editor).toMatchObject({
      class: { id: target },
      content: { title: content.title },
      settings: { kind: "READING", dueAt: null, lessonId: null },
      files: [{ versionId: kept.version.id, caption: "Giữ" }],
    });
    await trashAssignment(actor(), copy.id, {
      expectedVersion: editor.version,
    });
    const item = (await listAssignmentTrash(actor(), 1)).items.find(
      ({ id }) => id === copy.id,
    )!;
    await deleteAssignment(actor(), copy.id, { expectedVersion: item.version });
    expect(await owner.assignment.count({ where: { id: copy.id } })).toBe(0);
    const open = await published();
    expect(
      await rejects(
        deleteAssignment(actor(), open.id, { expectedVersion: open.version }),
      ),
    ).toMatchObject({
      code: "ASSIGNMENT_NOT_FOUND",
    });
  });

  it("gắn buổi: cùng lớp, chưa hủy, không quá 20 bài", async () => {
    const lesson = (inClass: string, status?: "CANCELLED") =>
      m03Lesson(owner, {
        workspaceId: teacher.workspaceId,
        classId: inClass,
        teacherId: teacher.userId,
        startsAt: later(48 + 3 * ++seq),
        status,
      });
    const here = await lesson(classId);
    const cancelled = await lesson(classId, "CANCELLED");
    const elsewhere = await lesson(await makeClass());
    expect(
      await rejects(
        createAssignment(actor(), { classId, lessonId: elsewhere.id }),
      ),
    ).toMatchObject({ code: "LESSON_NOT_FOUND" });
    expect(
      await rejects(
        createAssignment(actor(), { classId, lessonId: cancelled.id }),
      ),
    ).toMatchObject({ code: "LESSON_STATE_INVALID" });
    for (let i = 0; i < 20; i += 1)
      await m05Assignment(owner, {
        workspaceId: teacher.workspaceId,
        teacherId: teacher.userId,
        classId,
        lessonId: here.id,
        status: "DRAFT",
      });
    expect(
      await rejects(createAssignment(actor(), { classId, lessonId: here.id })),
    ).toMatchObject({ details: { reason: "LESSON_FULL" } });
    const list = await listAssignments(actor(), { lessonId: here.id });
    expect(list).toMatchObject({ total: 20, stages: { DRAFT: 20, OPEN: 0 } });
  });
});

describe("công bố", () => {
  it("giao cho cả lớp đang học, một sự kiện, bấm hai lần chỉ có hiệu lực một lần", async () => {
    const an = await makeStudent("an");
    const binh = await makeStudent("binh");
    const paused = await makeStudent("nghi", [
      { toStatus: "PAUSED", at: new Date(Date.now() - HOUR) },
    ]);
    const row = await draft({ dueAt: later() });
    expect(await visibleTo(an)).toEqual([]);
    const results = await Promise.allSettled([
      publishAssignment(actor(), row.id, { expectedVersion: row.version }),
      publishAssignment(actor(), row.id, { expectedVersion: row.version }),
    ]);
    const failed = results.filter((item) => item.status === "rejected");
    expect(failed).toHaveLength(1);
    expect((failed[0] as PromiseRejectedResult).reason).toMatchObject({
      code: "ASSIGNMENT_ALREADY_PUBLISHED",
    });
    const targets = await owner.assignmentTarget.findMany({
      where: { assignmentId: row.id },
    });
    expect(targets.map((target) => target.membershipId).sort()).toEqual(
      [an.membershipId, binh.membershipId].sort(),
    );
    const sent = await events("m05.assignment.published", row.id);
    expect(sent).toHaveLength(1);
    expect(
      (sent[0]!.payload as { targetIds: string[] }).targetIds.sort(),
    ).toEqual(targets.map((target) => target.id).sort());
    expect(await visibleTo(an)).toEqual([row.id]);
    expect(await visibleTo(paused)).toEqual([]);
  });

  it("công bố đồng thời với học viên quay lại lớp: đúng một lượt giao", async () => {
    for (let round = 0; round < 6; round += 1) {
      const back = await makeStudent("back", [
        { toStatus: "PAUSED", at: new Date(Date.now() - HOUR) },
      ]);
      const row = await draft();
      await Promise.all([
        publishAssignment(actor(), row.id, { expectedVersion: row.version }),
        changeMembership(actor(), back.membershipId, "RETURN", {
          expectedVersion: 0,
          reason: "Học lại",
        }),
      ]);
      expect(
        await owner.assignmentTarget.count({
          where: { assignmentId: row.id, membershipId: back.membershipId },
        }),
      ).toBe(1);
    }
  });

  it("học viên mở bài làm đồng thời với giáo viên cho tạm nghỉ: không khóa chéo", async () => {
    for (let round = 0; round < 6; round += 1) {
      const an = await makeStudent("an");
      const { id } = await published();
      const [draft, paused] = await Promise.allSettled([
        withM05Errors(() =>
          memberTransaction(an.actor, an.membershipId, async ({ tx }) => {
            const { row } = await lockMemberAssignment(tx, id);
            return openMemberDraft(tx, row, { copyCurrent: false });
          }),
        ),
        changeMembership(actor(), an.membershipId, "PAUSE", {
          expectedVersion: 0,
          reason: "Nghỉ ốm",
          effectiveDate: new Date().toISOString().slice(0, 10),
          keepSeat: true,
        }),
      ]);
      if (paused.status === "rejected") throw paused.reason;
      if (draft.status === "rejected")
        expect(draft.reason).toBeInstanceOf(DomainError);
    }
  });

  it("nêu đủ lý do chưa công bố được; không ghi gì khi bị chặn", async () => {
    const { id } = await createAssignment(actor(), { classId });
    const waiting = await document({ assetStatus: "PENDING" });
    const { version } = await saveAssignmentDraft(actor(), id, {
      expectedVersion: 0,
      ...content,
      ...settings,
      title: "",
      scope: "INDIVIDUAL",
      allowedForms: [],
      dueAt: later(-1),
      attachments: [{ versionId: waiting.version.id, caption: "" }],
    });
    const error = await rejects(
      publishAssignment(actor(), id, { expectedVersion: version }),
    );
    expect(error.code).toBe("ASSIGNMENT_NOT_PUBLISHABLE");
    expect([...(error.details!.issues as string[])].sort()).toEqual([
      "DUE_IN_PAST",
      "FILE_PROCESSING",
      "FORM_REQUIRED",
      "NO_STUDENTS",
      "TITLE_REQUIRED",
    ]);
    expect(
      await owner.assignment.findUniqueOrThrow({ where: { id } }),
    ).toMatchObject({ status: "DRAFT", version });
  });

  it("bài riêng chỉ tới người được chọn còn đang học", async () => {
    const an = await makeStudent("an");
    const binh = await makeStudent("binh");
    const left = await makeStudent("roi", [
      { toStatus: "WITHDRAWN", at: new Date(Date.now() - HOUR) },
    ]);
    const row = await published({
      scope: "INDIVIDUAL",
      membershipIds: [an.membershipId, left.membershipId],
    });
    expect(await visibleTo(an)).toEqual([row.id]);
    expect(await visibleTo(binh)).toEqual([]);
    expect(await targetOf(row.id, an.membershipId)).toMatchObject({
      source: "INDIVIDUAL",
    });
    expect(
      await owner.assignmentTarget.count({ where: { assignmentId: row.id } }),
    ).toBe(1);
  });

  it("hẹn giờ: tới giờ thì công bố đúng một lần; hỏng thì giữ nháp và báo lý do", async () => {
    const an = await makeStudent("an");
    const now = Date.now();
    const instant = (ms: number) => new Date(now + ms);
    const command = async (id: string) => {
      const editor = await getAssignmentEditor(actor(), id);
      return {
        expectedVersion: editor.version,
        draftToken: editor.draftToken,
        releaseId: editor.release?.id ?? null,
      };
    };
    const good = await draft({ dueAt: later(5) });
    expect(
      await rejects(
        scheduleAssignment(actor(), good.id, {
          ...(await command(good.id)),
          publishAt: later(6),
        }),
      ),
    ).toMatchObject({ details: { issues: ["DUE_BEFORE_SCHEDULE"] } });
    const scheduled = await scheduleAssignment(actor(), good.id, {
      ...(await command(good.id)),
      publishAt: instant(3_500),
    });
    expect((await getAssignment(actor(), good.id)).stage).toBe("SCHEDULED");
    await unscheduleAssignment(actor(), good.id, await command(good.id));
    const again = await scheduleAssignment(actor(), good.id, {
      ...(await command(good.id)),
      publishAt: instant(3_500),
    });
    expect(again.version).toBe(scheduled.version + 2);

    const bad = await draft({ dueAt: instant(4_000) });
    await scheduleAssignment(actor(), bad.id, {
      ...(await command(bad.id)),
      publishAt: instant(3_500),
    });
    const future = await draft();
    await scheduleAssignment(actor(), future.id, {
      ...(await command(future.id)),
      publishAt: later(1),
    });
    await new Promise((resolve) =>
      setTimeout(resolve, Math.max(0, now + 4_050 - Date.now())),
    );
    await Promise.all([
      runM05ScheduledPublish(ids.requestId),
      runM05ScheduledPublish(ids.requestId),
    ]);
    expect(await visibleTo(an)).toEqual([good.id]);
    expect(await events("m05.assignment.published", good.id)).toHaveLength(1);
    expect(await getAssignment(actor(), bad.id)).toMatchObject({
      stage: "DRAFT",
      scheduledPublishAt: null,
    });
    const failures = await events("m05.assignment.publish-failed", bad.id);
    expect(failures).toHaveLength(1);
    expect(failures[0]!.payload).toMatchObject({ reasons: ["DUE_IN_PAST"] });
    expect((await getAssignment(actor(), future.id)).stage).toBe("SCHEDULED");
  });

  it("chốt cấu hình và tệp; chỉ giáo viên của workspace đọc được lịch", async () => {
    const an = await makeStudent("an");
    const binh = await makeStudent("binh");
    const laterStudent = await makeStudent("chi");
    const v1 = await document();
    const v2 = await document();
    const lesson1 = await m03Lesson(owner, {
      workspaceId: teacher.workspaceId,
      teacherId: teacher.userId,
      classId,
      startsAt: later(24),
    });
    const lesson2 = await m03Lesson(owner, {
      workspaceId: teacher.workspaceId,
      teacherId: teacher.userId,
      classId,
      startsAt: later(50),
    });
    const firstDue = later(72);
    const newDue = later(96);
    const row = await draft({
      attachments: [{ versionId: v1.version.id, caption: "V1" }],
      links: [{ url: "https://example.com/v1", label: "V1" }],
      lessonId: lesson1.id,
      scope: "INDIVIDUAL",
      membershipIds: [an.membershipId, binh.membershipId],
      dueAt: firstDue,
      notifyOnPublish: false,
    });
    const editor = await getAssignmentEditor(actor(), row.id);
    const released = await scheduleAssignment(actor(), row.id, {
      expectedVersion: editor.version,
      draftToken: editor.draftToken,
      releaseId: null,
      publishAt: later(1),
    });
    const updated = await saveAssignmentDraft(actor(), row.id, {
      ...content,
      ...settings,
      expectedVersion: released.version,
      draftToken: editor.draftToken,
      title: "V2",
      body: "Nội dung phần hai",
      kind: "MIXED",
      gradeMode: "PASS_FAIL",
      maxScore: null,
      attachments: [{ versionId: v2.version.id, caption: "V2" }],
      links: [{ url: "https://example.com/v2", label: "V2" }],
      lessonId: lesson2.id,
      allowedForms: ["FILE"],
      dueAt: newDue,
      allowLate: true,
    });
    expect(
      (await getAssignmentEditor(actor(), row.id)).hasUnscheduledChanges,
    ).toBe(true);
    expect(await visibleTo(an)).toEqual([]);
    expect(
      await studentReadTransaction(an.actor, (tx) =>
        tx.assignmentRelease.findMany({ where: { id: released.releaseId } }),
      ),
    ).toEqual([]);
    expect(
      await tenantTransaction(actor(other), other.workspaceId, (tx) =>
        tx.assignmentReleaseAttachment.findMany({
          where: { releaseId: released.releaseId },
        }),
      ),
    ).toEqual([]);
    await expect(
      owner.assignmentRelease.update({
        where: { id: released.releaseId },
        data: { title: "không được sửa" },
      }),
    ).rejects.toThrow("M05_FROZEN");
    await expect(
      owner.assignmentReleaseAttachment.updateMany({
        where: { releaseId: released.releaseId },
        data: { caption: "không được sửa" },
      }),
    ).rejects.toThrow("M05_FROZEN");
    await expect(
      trashDocument(actor(), v1.document.id, {
        expectedVersion: v1.document.version,
      }),
    ).rejects.toMatchObject({ code: "DOCUMENT_IN_USE" });
    await owner.membership.update({
      where: { id: binh.membershipId },
      data: { status: "PAUSED" },
    });
    await publishAssignment(actor(), row.id, {
      expectedVersion: updated.version,
      draftToken: editor.draftToken,
      releaseId: released.releaseId,
      source: "SCHEDULED",
    });
    expect(await visibleTo(an)).toEqual([row.id]);
    expect(await visibleTo(binh)).toEqual([]);
    expect(await visibleTo(laterStudent)).toEqual([]);
    const result = await owner.assignment.findUniqueOrThrow({
      where: { id: row.id },
      include: {
        currentRevision: { include: { attachments: true } },
        draftRevision: { include: { attachments: true } },
      },
    });
    expect(result).toMatchObject({
      kind: "WRITING",
      scope: "INDIVIDUAL",
      lessonId: lesson1.id,
      dueAt: firstDue,
      allowLate: false,
      allowedForms: ["TEXT"],
      notifyOnPublish: false,
      currentRevision: {
        gradeMode: "NUMERIC",
        links: [{ url: "https://example.com/v1", label: "V1" }],
        attachments: [{ versionId: v1.version.id, caption: "V1" }],
      },
      draftRevision: {
        gradeMode: "PASS_FAIL",
        title: "V2",
        attachments: [{ versionId: v2.version.id, caption: "V2" }],
      },
    });
    const opened = await getAssignmentEditor(actor(), row.id);
    expect(opened.unappliedChanges).toMatchObject({
      settings: {
        dueAt: newDue,
        lessonId: lesson2.id,
        allowedForms: ["FILE"],
        scope: "CLASS",
      },
    });
    const recreated = await copyAssignment(actor(), row.id, {
      recoveryReleaseId: released.releaseId,
    });
    expect(await getAssignmentEditor(actor(), recreated.id)).toMatchObject({
      content: { title: "V2" },
      settings: { dueAt: newDue, lessonId: lesson2.id, allowedForms: ["FILE"] },
    });
    expect(
      (await getAssignmentEditor(actor(), row.id)).unappliedChanges,
    ).toBeNull();
  });

  it("thay đúng lịch; giao bản đang soạn phải xác nhận rõ", async () => {
    await makeStudent("an");
    const row = await draft();
    const editor = await getAssignmentEditor(actor(), row.id);
    const first = await scheduleAssignment(actor(), row.id, {
      expectedVersion: editor.version,
      draftToken: editor.draftToken,
      releaseId: null,
      publishAt: later(1),
    });
    const saved = await saveAssignmentDraft(actor(), row.id, {
      ...content,
      ...settings,
      expectedVersion: first.version,
      draftToken: editor.draftToken,
      title: "V2",
    });
    const second = await scheduleAssignment(actor(), row.id, {
      expectedVersion: saved.version,
      draftToken: editor.draftToken,
      releaseId: first.releaseId,
      publishAt: later(2),
    });
    expect(
      (await getAssignmentEditor(actor(), row.id)).hasUnscheduledChanges,
    ).toBe(false);
    await expect(
      unscheduleAssignment(actor(), row.id, {
        expectedVersion: second.version,
        draftToken: editor.draftToken,
        releaseId: first.releaseId,
      }),
    ).rejects.toMatchObject({ code: "ASSIGNMENT_DRAFT_STALE" });
    expect(
      (
        await owner.assignmentRelease.findUniqueOrThrow({
          where: { id: first.releaseId },
        })
      ).status,
    ).toBe("SUPERSEDED");
    const updated = await saveAssignmentDraft(actor(), row.id, {
      ...content,
      ...settings,
      expectedVersion: second.version,
      draftToken: editor.draftToken,
      title: "V3",
    });
    await expect(
      publishAssignment(actor(), row.id, { expectedVersion: updated.version }),
    ).rejects.toMatchObject({ code: "ASSIGNMENT_DRAFT_STALE" });
    await publishAssignment(actor(), row.id, {
      expectedVersion: updated.version,
      draftToken: editor.draftToken,
      releaseId: second.releaseId,
      source: "DRAFT",
    });
    expect(
      (
        await owner.assignmentRelease.findUniqueOrThrow({
          where: { id: second.releaseId },
        })
      ).status,
    ).toBe("CANCELLED");
    expect((await getAssignmentEditor(actor(), row.id)).content.title).toBe(
      "V3",
    );
  });

  it("dừng lịch nếu tệp đã mất, dù bản nháp đang soạn đã bỏ tệp", async () => {
    await makeStudent("an");
    const pinned = await document();
    const row = await draft({
      attachments: [{ versionId: pinned.version.id, caption: "" }],
    });
    const editor = await getAssignmentEditor(actor(), row.id);
    const publishAt = new Date(Date.now() + 2_000);
    const release = await scheduleAssignment(actor(), row.id, {
      expectedVersion: editor.version,
      draftToken: editor.draftToken,
      releaseId: null,
      publishAt,
    });
    await saveAssignmentDraft(actor(), row.id, {
      ...content,
      ...settings,
      expectedVersion: release.version,
      draftToken: editor.draftToken,
    });
    // Mô phỏng kho báo mất tệp ngoài luồng thùng rác. Luồng bình thường bị chặn khi bản hẹn dùng tệp.
    await owner.document.update({
      where: { id: pinned.document.id },
      data: { trashedAt: new Date() },
    });
    await new Promise((resolve) =>
      setTimeout(resolve, Math.max(0, publishAt.getTime() - Date.now()) + 40),
    );
    await runM05ScheduledPublish(ids.requestId);
    expect(
      await owner.assignmentRelease.findUniqueOrThrow({
        where: { id: release.releaseId },
      }),
    ).toMatchObject({
      status: "FAILED",
      reasons: expect.arrayContaining(["FILE_ERROR"]),
    });
    expect((await getAssignmentEditor(actor(), row.id)).stage).toBe("DRAFT");
  });

  it("workspace bị khóa: bài hẹn chờ, mở khóa xong mới công bố", async () => {
    const row = await draft();
    const draftEditor = await getAssignmentEditor(actor(), row.id);
    const publishAt = new Date(Date.now() + 1_500);
    await scheduleAssignment(actor(), row.id, {
      expectedVersion: row.version,
      draftToken: draftEditor.draftToken,
      releaseId: null,
      publishAt,
    });
    await new Promise((resolve) =>
      setTimeout(resolve, Math.max(0, publishAt.getTime() - Date.now()) + 35),
    );
    const status = (value: "LOCKED" | "ACTIVE") =>
      owner.workspace.update({
        where: { id: teacher.workspaceId },
        data: { status: value },
      });
    const stage = async () =>
      (await owner.assignment.findUniqueOrThrow({ where: { id: row.id } }))
        .status;
    await status("LOCKED");
    try {
      await runM05ScheduledPublish(ids.requestId);
      expect(await stage()).toBe("DRAFT");
    } finally {
      await status("ACTIVE");
    }
    await runM05ScheduledPublish(ids.requestId);
    expect(await stage()).toBe("PUBLISHED");
  });
});

describe("Thùng rác bài tập", () => {
  it("chuyển bài đã đóng và bài nháp của lớp đã lưu trữ vào Thùng rác", async () => {
    const student = await makeStudent("archived");
    const publishedRow = await published();
    const draftRow = await draft({ title: "Bản nháp của lớp lưu trữ" });
    const target = await targetOf(publishedRow.id, student.membershipId);
    const attempt = await m05Attempt(owner, { targetId: target.id });
    const grade = await m05Grade(owner, {
      attemptId: attempt.id,
      teacherId: teacher.userId,
    });
    const klass = await owner.classroom.findUniqueOrThrow({
      where: { id: classId },
    });
    await owner.workspaceUsage.update({
      where: { workspaceId: teacher.workspaceId },
      data: { classCount: { increment: 1 } },
    });
    const completed = await completeClass(actor(), classId, {
      expectedVersion: klass.version,
      completionMode: "MATERIALS_AND_RESULTS",
      confirm: true,
    });
    await archiveClass(actor(), classId, {
      expectedVersion: completed.version,
    });

    const detail = await getAssignment(actor(), publishedRow.id);
    expect(detail).toMatchObject({
      stage: "CLOSED",
      writable: false,
      canTrash: true,
    });
    await trashAssignment(actor(), detail.id, {
      expectedVersion: detail.version,
    });
    await trashAssignment(actor(), draftRow.id, {
      expectedVersion: draftRow.version,
    });

    expect(
      (await listAssignmentTrash(actor(), 1)).items.map(({ id }) => id),
    ).toEqual(expect.arrayContaining([detail.id, draftRow.id]));
    expect(
      (await owner.classroom.findUniqueOrThrow({ where: { id: classId } }))
        .status,
    ).toBe("ARCHIVED");
    expect(await owner.gradeRevision.count({ where: { id: grade.id } })).toBe(
      1,
    );
  });

  it("ẩn bài đã giao và chỉ xóa dữ liệu liên quan khi xác nhận trong Thùng rác", async () => {
    const student = await makeStudent("trash");
    const documentInLibrary = await document();
    const row = await published({
      attachments: [{ versionId: documentInLibrary.version.id, caption: "" }],
    });
    const target = await targetOf(row.id, student.membershipId);
    const submissionFile = await m05Asset(owner, {
      workspaceId: teacher.workspaceId,
      createdById: student.actor.id,
      purpose: "SUBMISSION_FILE",
    });
    const gradeFile = await m05Asset(owner, {
      workspaceId: teacher.workspaceId,
      createdById: teacher.userId,
      purpose: "GRADE_FILE",
    });
    const attempt = await m05Attempt(owner, {
      targetId: target.id,
      assetIds: [submissionFile.id],
    });
    const grade = await m05Grade(owner, {
      attemptId: attempt.id,
      teacherId: teacher.userId,
      assetIds: [gradeFile.id],
    });
    const dispute = await memberTransaction(
      student.actor,
      student.membershipId,
      ({ tx }) =>
        openMemberDispute(tx, {
          gradeRevisionId: grade.id,
          body: "Xem lại giúp em.",
        }),
    );
    const resubmit = await m05Resubmit(owner, {
      targetId: target.id,
      teacherId: teacher.userId,
    });
    const second = await m05Attempt(owner, {
      targetId: target.id,
      state: "DRAFT",
    });
    await owner.submissionAttempt.update({
      where: { id: second.id },
      data: { resubmitRequestId: resubmit.id },
    });
    await owner.gradePrivateNote.create({
      data: {
        attemptId: attempt.id,
        workspaceId: teacher.workspaceId,
        updatedById: teacher.userId,
        body: "Ghi chú riêng.",
      },
    });

    const results = () =>
      studentReadTransaction(student.actor, (tx) =>
        memberResults(tx, student.membershipId, row.id),
      );
    expect(await visibleTo(student)).toContain(row.id);
    expect(await results()).toHaveLength(1);
    await trashAssignment(actor(), row.id, { expectedVersion: row.version });
    expect(await visibleTo(student)).not.toContain(row.id);
    expect(await results()).toEqual([]);
    expect(await listAssignments(actor(), { classId })).toMatchObject({
      items: [],
    });
    expect(await rejects(readAttempt(actor(), attempt.id))).toMatchObject({
      code: "SUBMISSION_NOT_FOUND",
    });
    expect(await owner.gradeRevision.count({ where: { id: grade.id } })).toBe(
      1,
    );
    expect(
      await owner.submissionAttempt.count({ where: { id: second.id } }),
    ).toBe(1);

    const item = (await listAssignmentTrash(actor(), 1)).items.find(
      ({ id }) => id === row.id,
    )!;
    expect(item).toMatchObject({ title: content.title });
    const command = { expectedVersion: item.version };
    expect(
      await rejects(deleteAssignment(actor(other), row.id, command)),
    ).toMatchObject({
      code: "ASSIGNMENT_NOT_FOUND",
    });
    await deleteAssignment(actor(), row.id, command);
    expect(await listAssignmentTrash(actor(), 1)).toMatchObject({
      items: expect.not.arrayContaining([
        expect.objectContaining({ id: row.id }),
      ]),
    });
    expect(await owner.assignment.count({ where: { id: row.id } })).toBe(0);
    expect(
      await owner.submissionAttempt.count({
        where: { id: { in: [attempt.id, second.id] } },
      }),
    ).toBe(0);
    expect(await owner.gradeDispute.count({ where: { id: dispute } })).toBe(0);
    expect(
      await owner.gradeAttachment.count({
        where: { gradeRevisionId: grade.id },
      }),
    ).toBe(0);
    expect(
      await owner.submissionFile.count({
        where: { assetId: submissionFile.id },
      }),
    ).toBe(0);
    expect(
      await owner.documentVersion.count({
        where: { id: documentInLibrary.version.id },
      }),
    ).toBe(1);
  });
});

describe("Audit 06: không mất bản nháp đề", () => {
  const stale = { code: "ASSIGNMENT_DRAFT_STALE" };

  it("TC-A09: xóa bằng phiên bản cũ bị từ chối, bản mới và tệp còn nguyên", async () => {
    const doc = await document();
    const row = await draft();
    const other = await saveAssignmentDraft(actor(), row.id, {
      expectedVersion: row.version,
      ...content,
      ...settings,
      title: "Bản của máy B",
      attachments: [{ versionId: doc.version.id, caption: "" }],
    });
    expect(
      await rejects(
        trashAssignment(actor(), row.id, { expectedVersion: row.version }),
      ),
    ).toMatchObject({ ...stale, details: { currentVersion: other.version } });
    expect(await getAssignmentEditor(actor(), row.id)).toMatchObject({
      version: other.version,
      content: { title: "Bản của máy B" },
      files: [{ versionId: doc.version.id }],
    });
    expect(await rejects(trashAssignment(actor(), row.id, {}))).toMatchObject({
      name: "ZodError",
    });
    expect(await events("m05.assignment.trashed", row.id)).toHaveLength(0);
  });

  it("TC-A10: xóa và công bố cùng lúc chỉ một lệnh thành công", async () => {
    for (let round = 0; round < 4; round += 1) {
      const row = await draft();
      const input = { expectedVersion: row.version };
      const [removed, opened] = await Promise.allSettled([
        trashAssignment(actor(), row.id, input),
        publishAssignment(actor(), row.id, input),
      ]);
      expect(
        [removed, opened].filter((item) => item.status === "fulfilled"),
      ).toHaveLength(1);
      const left = await owner.assignment.findUnique({ where: { id: row.id } });
      expect(left?.status).toBe(
        opened.status === "fulfilled" ? "PUBLISHED" : "DRAFT",
      );
      expect(Boolean(left?.trashedAt)).toBe(removed.status === "fulfilled");
    }
  });

  it("TC-A12: gửi lại lệnh xóa sau khi mất phản hồi không chạm bài khác", async () => {
    const row = await draft();
    const input = { expectedVersion: row.version };
    await trashAssignment(actor(), row.id, input);
    const next = await draft();
    expect(
      await rejects(trashAssignment(actor(), row.id, input)),
    ).toMatchObject({ code: "ASSIGNMENT_NOT_FOUND" });
    expect(await owner.assignment.count({ where: { id: next.id } })).toBe(1);
  });

  it("lớp chỉ đọc không xóa được bài nháp", async () => {
    const row = await draft();
    await owner.classroom.update({
      where: { id: classId },
      data: { status: "COMPLETED", completedAt: new Date() },
    });
    expect(
      await rejects(
        trashAssignment(actor(), row.id, { expectedVersion: row.version }),
      ),
    ).toMatchObject({ code: "CLASS_STATE_INVALID" });
    expect(await owner.assignment.count({ where: { id: row.id } })).toBe(1);
  });

  it("TC-A13: lệnh của bản sửa đã bỏ không chạm bản sửa mới trùng số phiên bản", async () => {
    const row = await published();
    const a = await revise(row.id, { title: "Bản sửa A" });
    const ofA = { expectedVersion: a.version, draftToken: a.draftToken };
    await discardAssignmentRevision(actor(), row.id, ofA);
    const b = await revise(row.id, { title: "Bản sửa B" });
    expect(b.version).toBe(a.version);
    expect(b.draftToken).not.toBe(a.draftToken);
    for (const attempt of [
      () => saveAssignmentDraft(actor(), row.id, { ...ofA, ...content }),
      () => discardAssignmentRevision(actor(), row.id, ofA),
      () => reviseAssignment(actor(), row.id, { ...ofA, changeKind: "MINOR" }),
      // Trang mở từ trước khi có định danh: cũng không được ghi đè.
      () =>
        saveAssignmentDraft(actor(), row.id, {
          expectedVersion: b.version,
          ...content,
        }),
    ])
      expect(await rejects(attempt())).toMatchObject(stale);
    expect((await getAssignmentEditor(actor(), row.id)).content.title).toBe(
      "Bản sửa B",
    );
  });

  it("TC-A13: phần soạn trên đề cũ không lưu đè đề vừa đăng", async () => {
    const row = await published();
    const before = await getAssignmentEditor(actor(), row.id);
    const saved = await revise(row.id, { title: "Đề số 2" });
    await reviseAssignment(actor(), row.id, {
      expectedVersion: saved.version,
      draftToken: saved.draftToken,
      changeKind: "MINOR",
    });
    const after = await getAssignmentEditor(actor(), row.id);
    expect(after.version).toBe(before.version);
    expect(
      await rejects(
        saveAssignmentDraft(actor(), row.id, {
          expectedVersion: before.version,
          draftToken: before.draftToken,
          ...content,
        }),
      ),
    ).toMatchObject(stale);
    expect(after).toMatchObject({
      hasDraft: false,
      content: { title: "Đề số 2" },
    });
  });

  it("bài nháp vừa được công bố ở nơi khác: lượt tự lưu cũ không tạo bản sửa", async () => {
    const row = await draft();
    const editor = await getAssignmentEditor(actor(), row.id);
    await publishAssignment(actor(), row.id, { expectedVersion: row.version });
    expect(
      await rejects(
        saveAssignmentDraft(actor(), row.id, {
          expectedVersion: 0,
          draftToken: editor.draftToken,
          ...content,
          ...settings,
        }),
      ),
    ).toMatchObject(stale);
    expect((await getAssignmentEditor(actor(), row.id)).hasDraft).toBe(false);
  });
});

describe("bài đã công bố", () => {
  it("sửa đề: học viên thấy bản cũ tới khi đăng; đổi yêu cầu gia hạn riêng người đã nộp", async () => {
    const an = await makeStudent("an");
    const binh = await makeStudent("binh");
    const row = await published({ dueAt: later(24) });
    const anTarget = await targetOf(row.id, an.membershipId);
    const binhTarget = await targetOf(row.id, binh.membershipId);
    const attempt = await m05Attempt(owner, { targetId: anTarget.id });

    const saved = await revise(row.id, {
      title: "Viết hai đoạn văn",
    });
    expect((await getAssignment(actor(), row.id)).content.title).toBe(
      content.title,
    );
    expect(await getAssignmentEditor(actor(), row.id)).toMatchObject({
      revising: true,
      hasDraft: true,
      submittedCount: 1,
      version: saved.version,
      content: { title: "Viết hai đoạn văn" },
    });
    expect(
      await rejects(
        reviseAssignment(actor(), row.id, {
          expectedVersion: saved.version,
          draftToken: saved.draftToken,
          changeKind: "MAJOR",
        }),
      ),
    ).toMatchObject({ name: "ZodError" });
    const newDue = later(72);
    const done = await reviseAssignment(actor(), row.id, {
      expectedVersion: saved.version,
      draftToken: saved.draftToken,
      changeKind: "MAJOR",
      changeNote: "Thêm một đoạn",
      due: { mode: "SUBMITTED", dueAt: newDue },
    });
    expect(done.number).toBe(2);
    expect((await targetOf(row.id, an.membershipId)).individualDueAt).toEqual(
      newDue,
    );
    expect((await targetOf(row.id, binh.membershipId)).individualDueAt).toBe(
      null,
    );
    // Bài nộp cũ vẫn ghim bản đề cũ (ASSIGNMENT-027).
    const detail = await getAssignment(actor(), row.id);
    expect(
      detail.revisions.map((item) => [
        item.number,
        item.isCurrent,
        item.submissions,
      ]),
    ).toEqual([
      [2, true, 0],
      [1, false, 1],
    ]);
    expect(detail.dueChanges).toMatchObject([{ kind: "INDIVIDUAL" }]);
    expect(
      (
        await owner.submissionAttempt.findUniqueOrThrow({
          where: { id: attempt.id },
        })
      ).revisionId,
    ).toBe(detail.revisions[1]!.id);
    const [event] = await events("m05.assignment.revised", row.id);
    expect(
      (event!.payload as { targetIds: string[] }).targetIds.sort(),
    ).toEqual([anTarget.id, binhTarget.id].sort());

    // Bỏ bản sửa đang soạn: đề hiện hành giữ nguyên.
    const next = await revise(row.id, {
      title: "Nháp bỏ đi",
    });
    await discardAssignmentRevision(actor(), row.id, {
      expectedVersion: next.version,
      draftToken: next.draftToken,
    });
    expect(await getAssignmentEditor(actor(), row.id)).toMatchObject({
      hasDraft: false,
      version: 0,
      content: { title: "Viết hai đoạn văn" },
    });
  });

  it("đã có bản chấm thì khóa thang điểm, vẫn sửa được chữ", async () => {
    const an = await makeStudent("an");
    const row = await published();
    const target = await targetOf(row.id, an.membershipId);
    const attempt = await m05Attempt(owner, { targetId: target.id });
    await m05Grade(owner, {
      attemptId: attempt.id,
      teacherId: teacher.userId,
      state: "DRAFT",
      score: 5,
    });
    expect(
      await rejects(
        revise(row.id, {
          maxScore: 20,
        }),
      ),
    ).toMatchObject({ code: "GRADE_CONFIG_LOCKED" });
    const saved = await revise(row.id, {
      body: "Sửa lỗi chính tả",
    });
    await reviseAssignment(actor(), row.id, {
      expectedVersion: saved.version,
      draftToken: saved.draftToken,
      changeKind: "MINOR",
    });
    expect(await getAssignment(actor(), row.id)).toMatchObject({
      gradeLocked: true,
      content: { body: "Sửa lỗi chính tả" },
      counts: { assigned: 1, submitted: 1, ungraded: 1, gradeDrafts: 1 },
    });
  });

  it("đổi hạn chung: lưu lịch sử, chỉ báo người theo hạn chung chưa nộp", async () => {
    const an = await makeStudent("an");
    const binh = await makeStudent("binh");
    const row = await published({ dueAt: later(24) });
    const anTarget = await targetOf(row.id, an.membershipId);
    const binhTarget = await targetOf(row.id, binh.membershipId);
    await m05Attempt(owner, { targetId: anTarget.id });
    expect(
      await rejects(
        changeAssignmentDue(actor(), row.id, {
          expectedVersion: row.version,
          dueAt: later(-1),
        }),
      ),
    ).toMatchObject({ code: "DUE_IN_PAST" });
    const changed = await changeAssignmentDue(actor(), row.id, {
      expectedVersion: row.version,
      dueAt: later(48),
      allowLate: true,
      reason: "Trùng kỳ thi",
    });
    expect(changed.allowLate).toBe(true);
    const [event] = await events("m05.assignment.due-changed", row.id);
    expect(event!.payload).toMatchObject({ targetIds: [binhTarget.id] });
    expect((await getAssignment(actor(), row.id)).dueChanges).toMatchObject([
      { kind: "CLASS", reason: "Trùng kỳ thi", studentName: null },
    ]);
    // Lưu lại cùng giá trị: không thêm lịch sử, không báo lại.
    const same = await changeAssignmentDue(actor(), row.id, {
      expectedVersion: changed.version,
      dueAt: changed.dueAt,
    });
    expect(same.version).toBe(changed.version);
  });

  it("đóng, mở lại có hạn mới, đổi cài đặt, thu hồi", async () => {
    const an = await makeStudent("an");
    const binh = await makeStudent("binh");
    const row = await published();
    const anTarget = await targetOf(row.id, an.membershipId);
    await m05Attempt(owner, { targetId: anTarget.id });
    const updated = await updateAssignmentSettings(actor(), row.id, {
      expectedVersion: row.version,
      kind: "GRAMMAR",
      allowedForms: ["TEXT", "LINK"],
    });
    const closed = await closeAssignment(actor(), row.id, {
      expectedVersion: updated.version,
    });
    expect(await getAssignment(actor(), row.id)).toMatchObject({
      stage: "CLOSED",
      closeReason: "MANUAL",
      kind: "GRAMMAR",
    });
    expect(
      await rejects(
        reopenAssignment(actor(), row.id, {
          expectedVersion: closed.version,
          dueAt: later(-1),
        }),
      ),
    ).toMatchObject({ code: "DUE_IN_PAST" });
    const open = await reopenAssignment(actor(), row.id, {
      expectedVersion: closed.version,
      dueAt: null,
    });
    await withdrawAssignment(actor(), row.id, {
      expectedVersion: open.version,
      reason: "Giao nhầm lớp",
    });
    expect(await getAssignment(actor(), row.id)).toMatchObject({
      stage: "WITHDRAWN",
      withdrawReason: "Giao nhầm lớp",
    });
    expect(await visibleTo(binh)).toEqual([]);
    expect(await visibleTo(an)).toEqual([row.id]);
    const [event] = await events("m05.assignment.withdrawn", row.id);
    expect((event!.payload as { targetIds: string[] }).targetIds).toEqual([
      (await targetOf(row.id, binh.membershipId)).id,
    ]);
    expect(
      await rejects(
        reopenAssignment(actor(), row.id, {
          expectedVersion: open.version + 1,
          dueAt: null,
        }),
      ),
    ).toMatchObject({ code: "ASSIGNMENT_STATE_INVALID" });
  });

  it("giao thêm từng người: bài hết hạn cần hạn riêng; thu hồi rồi giao lại", async () => {
    const an = await makeStudent("an");
    const row = await published({ dueAt: later(24) });
    const late = await makeStudent("muon");
    // Hạn vừa trôi qua (vẫn sau giờ công bố nên đúng ràng buộc database).
    const { publishedAt } = await owner.assignment.findUniqueOrThrow({
      where: { id: row.id },
    });
    await owner.assignment.update({
      where: { id: row.id },
      data: { dueAt: new Date(publishedAt!.getTime() + 1) },
    });
    expect(
      (await listAssignableMembers(actor(), row.id)).items.map(
        (item) => item.membershipId,
      ),
    ).toEqual([late.membershipId]);
    const add = (dueAt: Date | null) =>
      addAssignmentTargets(actor(), row.id, {
        membershipIds: [late.membershipId],
        dueAt,
      });
    expect(await rejects(add(null))).toMatchObject({ code: "DUE_IN_PAST" });
    expect(await add(later(12))).toEqual({ assigned: 1 });
    expect(await add(later(12))).toEqual({ assigned: 0 });
    expect(await visibleTo(late)).toEqual([row.id]);

    const anTarget = await targetOf(row.id, an.membershipId);
    await revokeAssignmentTarget(actor(), row.id, anTarget.id, {});
    expect(await visibleTo(an)).toEqual([]);
    const list = await listAssignmentTargets(actor(), row.id);
    expect(
      list.items.find((item) => item.id === anTarget.id)?.revokedAt,
    ).toBeInstanceOf(Date);
    await addAssignmentTargets(actor(), row.id, {
      membershipIds: [an.membershipId],
      dueAt: later(12),
    });
    expect((await targetOf(row.id, an.membershipId)).id).toBe(anTarget.id);
    expect(await visibleTo(an)).toEqual([row.id]);
    const stranger = await makeStudent("la", undefined, await makeClass());
    expect(
      await rejects(
        addAssignmentTargets(actor(), row.id, {
          membershipIds: [stranger.membershipId],
          dueAt: later(12),
        }),
      ),
    ).toMatchObject({ code: "TARGET_NOT_ELIGIBLE" });
  });

  it("số liệu: chờ nộp lại không tính là đã nộp; đã trả thì hết cần chấm", async () => {
    const [an, binh, chi] = [
      await makeStudent("an"),
      await makeStudent("binh"),
      await makeStudent("chi"),
    ];
    const row = await published();
    const attemptOf = async (membershipId: string) =>
      m05Attempt(owner, {
        targetId: (await targetOf(row.id, membershipId)).id,
      });
    const first = await attemptOf(an.membershipId);
    await attemptOf(binh.membershipId);
    const third = await attemptOf(chi.membershipId);
    await m05Grade(owner, {
      attemptId: first.id,
      teacherId: teacher.userId,
      state: "RETURNED",
      score: 8,
    });
    await m05Grade(owner, {
      attemptId: third.id,
      teacherId: teacher.userId,
      state: "RETURNED",
      score: 4,
    });
    await m05Resubmit(owner, {
      targetId: (await targetOf(row.id, chi.membershipId)).id,
      teacherId: teacher.userId,
    });
    const { items } = await listAssignments(actor(), { classId });
    expect(items[0]!.counts).toEqual({
      assigned: 3,
      submitted: 2,
      late: 0,
      ungraded: 1,
      gradeDrafts: 0,
      returned: 1,
      disputes: 0,
    });
    const todos = await assignmentTodos(actor(), { classId });
    expect(todos).toMatchObject({
      assignments: 1,
      totals: { ungraded: 1, gradeDrafts: 0, disputes: 0 },
    });
    const { items: targets } = await listAssignmentTargets(actor(), row.id);
    const of = (membershipId: string) =>
      targets.find((item) => item.student.membershipId === membershipId)!;
    expect(of(an.membershipId)).toMatchObject({
      needsGrading: false,
      grade: { score: 8, maxScore: 10 },
    });
    expect(of(binh.membershipId).needsGrading).toBe(true);
    expect(of(chi.membershipId)).toMatchObject({
      needsGrading: false,
      grade: { score: 4 },
    });
  });

  it("lọc và tìm danh sách; workspace khác không thấy", async () => {
    await draft({ title: "Đọc hiểu chương Một" });
    const open = await published({ title: "Từ vựng", dueAt: later(24) });
    const all = await listAssignments(actor(), { classId });
    expect(all).toMatchObject({
      total: 2,
      stages: { DRAFT: 1, OPEN: 1, SCHEDULED: 0 },
    });
    const ids = async (filter: Record<string, unknown>) =>
      (await listAssignments(actor(), { classId, ...filter })).items.map(
        (item) => item.title,
      );
    expect(await ids({ q: "doc hieu" })).toEqual(["Đọc hiểu chương Một"]);
    expect(await ids({ due: "SOON" })).toEqual(["Từ vựng"]);
    expect(await ids({ stage: "CLOSED" })).toEqual([]);
    const page = await listAssignments(actor(), { classId, limit: 1 });
    expect(page.nextCursor).toBe("1");
    expect((await listAssignments(actor(other), { classId })).total).toBe(0);
    expect(await rejects(getAssignment(actor(other), open.id))).toMatchObject({
      code: "ASSIGNMENT_NOT_FOUND",
    });
  });
});

describe("tệp đề bài và kho tài liệu", () => {
  it("bài đã giao giữ tài liệu: không vào thùng rác, báo mã bài", async () => {
    await makeStudent("an");
    const doc = await document();
    const row = await published({
      attachments: [{ versionId: doc.version.id, caption: "" }],
    });
    const { code } = await getAssignment(actor(), row.id);
    const share = await m04Share(owner, {
      workspaceId: teacher.workspaceId,
      teacherId: teacher.userId,
      versionId: doc.version.id,
      classId,
    });
    expect((await shareImpact(actor(), share.id)).assignments).toMatchObject([
      { id: row.id, code },
    ]);
    expect(
      await rejects(
        trashDocument(actor(), doc.document.id, {
          release: {
            shareIds: [share.id],
            lessonDocumentIds: [],
            reason: "Dọn kho",
          },
        }),
      ),
    ).toMatchObject({
      code: "DOCUMENT_IN_USE",
      details: { assignments: [{ code }] },
    });
    expect(
      (await getDocument(actor(), doc.document.id)).usage.assignments,
    ).toMatchObject([{ id: row.id }]);

    // Thay tệp trong đề rồi thì bỏ được.
    const saved = await revise(row.id);
    await reviseAssignment(actor(), row.id, {
      expectedVersion: saved.version,
      draftToken: saved.draftToken,
      changeKind: "MINOR",
    });
    await trashDocument(actor(), doc.document.id, {
      release: {
        shareIds: [share.id],
        lessonDocumentIds: [],
        reason: "Dọn kho",
      },
    });
  });

  it("bản đề cũ có người đã nộp vẫn giữ phiên bản", async () => {
    const an = await makeStudent("an");
    const doc = await document();
    const row = await published({
      attachments: [{ versionId: doc.version.id, caption: "" }],
    });
    await m05Attempt(owner, {
      targetId: (await targetOf(row.id, an.membershipId)).id,
    });
    const saved = await revise(row.id);
    await reviseAssignment(actor(), row.id, {
      expectedVersion: saved.version,
      draftToken: saved.draftToken,
      changeKind: "MINOR",
    });
    expect(
      await rejects(trashDocument(actor(), doc.document.id)),
    ).toMatchObject({ code: "DOCUMENT_IN_USE" });
    // Có phiên bản mới thì phiên bản cũ vẫn không bỏ được.
    await owner.document.update({
      where: { id: doc.document.id },
      data: { currentVersionId: null },
    });
    expect(
      await rejects(removeVersion(actor(), doc.document.id, doc.version.id)),
    ).toMatchObject({ code: "VERSION_IN_USE" });
  });

  it("công bố đồng thời với bỏ tài liệu: chỉ một bên thắng", async () => {
    for (let round = 0; round < 5; round += 1) {
      const doc = await document();
      const row = await draft({
        attachments: [{ versionId: doc.version.id, caption: "" }],
      });
      const results = await Promise.allSettled([
        publishAssignment(actor(), row.id, { expectedVersion: row.version }),
        trashDocument(actor(), doc.document.id),
      ]);
      expect(
        results.filter((item) => item.status === "fulfilled"),
      ).toHaveLength(1);
    }
  });

  it("thư mục Tệp bài tập: tạo một lần dù gọi đồng thời", async () => {
    const results = await Promise.all([
      ensureAssignmentFolder(actor()),
      ensureAssignmentFolder(actor()),
    ]);
    expect(results[0]).toEqual(results[1]);
    expect(await ensureAssignmentFolder(actor())).toEqual(results[0]);
  });
});
