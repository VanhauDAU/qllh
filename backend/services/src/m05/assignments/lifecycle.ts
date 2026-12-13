import { readQuiz } from "./common";
import { isDeepStrictEqual } from "node:util";
/**
 * Bài đã công bố (thiết kế 8.4, 8.7, 8.8): đăng bản sửa đề, đổi hạn, đổi cài đặt,
 * đóng, mở lại, thu hồi. `expectedVersion` là `Assignment.version`, riêng đăng
 * bản sửa dùng phiên bản của bản sửa đề.
 */
import {
  assignmentDueSchema,
  assignmentReopenSchema,
  assignmentReviseSchema,
  assignmentSettingsSchema,
  assignmentVersionSchema,
  assignmentWithdrawSchema,
  classAllows,
  contentIssues,
  DomainError,
  dueIsFuture,
  M05_EVENTS,
} from "@qllh/domain";
import type { M02Actor } from "../../m02/shared";
import { lockLibrary } from "../../m04/library/common";
import { dbNow, lockAssignment, teacherTransaction } from "../shared/context";
import { m05Error, withM05Errors } from "../shared/errors";
import { recordM05 } from "../shared/events";
import { signalAssignment } from "../shared/signals";
import {
  assertClassOpen,
  assertDraftToken,
  assertExpected,
  assignmentLimits,
  contentFacts,
  revisionFiles,
  type Scope,
} from "./common";
import { assertGradeConfig, assertLesson, countSubmitted } from "./draft";
import { assignmentSearchText } from "./common";

type Locked = Awaited<ReturnType<typeof lockAssignment>>;
const iso = (value: Date | null) => value?.toISOString() ?? null;
const sameTime = (a: Date | null, b: Date | null) =>
  (a?.getTime() ?? null) === (b?.getTime() ?? null);

/** Khóa bài rồi chạy lệnh của giáo viên; gom phần lặp của mọi lệnh ở đây. */
function command<T>(
  actor: M02Actor,
  assignmentId: string,
  work: (scope: Scope, row: Locked) => Promise<T>,
) {
  return withM05Errors(() =>
    teacherTransaction(actor, { write: true }, async ({ tx, workspaceId }) =>
      work(
        { tx, workspaceId },
        await lockAssignment({ tx, workspaceId }, assignmentId),
      ),
    ),
  );
}

/** Học viên còn được giao và chưa nộp lần nào (người cần biết hạn mới). */
async function pendingTargets(
  { tx, workspaceId }: Scope,
  assignmentId: string,
  options: { followsClassDue?: boolean } = {},
) {
  const rows = await tx.assignmentTarget.findMany({
    where: {
      workspaceId,
      assignmentId,
      revokedAt: null,
      ...(options.followsClassDue ? { individualDueAt: null } : {}),
      OR: [
        { submission: { is: null } },
        { submission: { is: { currentAttemptId: null } } },
      ],
    },
    select: { id: true },
  });
  return rows.map((row) => row.id);
}

async function writeClassDue(
  { tx, workspaceId }: Scope,
  actor: M02Actor,
  row: Pick<Locked, "id" | "dueAt">,
  dueAt: Date | null,
  reason: string,
) {
  await tx.assignmentDueChange.create({
    data: {
      workspaceId,
      assignmentId: row.id,
      kind: "CLASS",
      fromDueAt: row.dueAt,
      toDueAt: dueAt,
      reason: reason || null,
      actorId: actor.id,
    },
  });
}

async function assertFuture(scope: Scope, dueAt: Date | null) {
  if (!dueIsFuture(dueAt, await dbNow(scope.tx))) throw m05Error("DUE_IN_PAST");
}

// ---------------------------------------------------------------------------
// Đăng bản sửa đề (8.7)
// ---------------------------------------------------------------------------

export async function reviseAssignment(
  actor: M02Actor,
  assignmentId: string,
  rawInput: unknown,
) {
  const input = assignmentReviseSchema.parse(rawInput);
  return command(actor, assignmentId, async (scope, row) => {
    const { tx, workspaceId } = scope;
    assertClassOpen(row.classroom.status);
    if (row.status !== "PUBLISHED") throw m05Error("ASSIGNMENT_NOT_OPEN");
    assertDraftToken(row, input.draftToken);
    if (!row.draftRevisionId) throw m05Error("ASSIGNMENT_STATE_INVALID");
    await lockLibrary(tx, workspaceId);
    const draft = await tx.assignmentRevision.findFirstOrThrow({
      where: { id: row.draftRevisionId, workspaceId },
    });
    assertExpected(draft.version, input.expectedVersion);
    const limits = await assignmentLimits(tx);
    const issues = contentIssues(
      contentFacts(draft, await revisionFiles(scope, draft.id), limits),
      limits,
    );
    const current = await tx.assignmentRevision.findUniqueOrThrow({
      where: { id: row.currentRevisionId ?? "" },
      select: { quiz: true },
    });
    // Đổi cài đặt xem lại (reveal) không đổi đề nên vẫn là thay đổi nhỏ.
    const withoutReveal = (quiz: unknown) => {
      const parsed = readQuiz(quiz);
      return parsed ? { ...parsed, reveal: undefined } : quiz;
    };
    if (
      input.changeKind === "MINOR" &&
      !isDeepStrictEqual(withoutReveal(current.quiz), withoutReveal(draft.quiz))
    )
      throw m05Error("ASSIGNMENT_NOT_PUBLISHABLE", {
        issues: ["QUIZ_INVALID"],
      });
    if (issues.length) throw m05Error("ASSIGNMENT_NOT_PUBLISHABLE", { issues });
    if (
      !isDeepStrictEqual(
        readQuiz(current.quiz)?.assessment,
        readQuiz(draft.quiz)?.assessment,
      ) &&
      (await countSubmitted(scope, row.id)) > 0
    )
      throw m05Error("GRADE_CONFIG_LOCKED");
    await assertGradeConfig(scope, row, draft);
    const now = await dbNow(tx);
    const due = input.due;
    if (due.mode !== "KEEP" && !dueIsFuture(due.dueAt, now))
      throw m05Error("DUE_IN_PAST");

    await tx.assignmentRevision.update({
      where: { id: draft.id },
      data: {
        title: draft.title.trim(),
        changeKind: input.changeKind,
        changeNote: input.changeNote || null,
        publishedAt: now,
        publishedById: actor.id,
      },
    });
    const classDue = due.mode === "CLASS" && !sameTime(due.dueAt, row.dueAt);
    if (due.mode === "CLASS" && classDue)
      await writeClassDue(scope, actor, row, due.dueAt, "");
    if (due.mode === "SUBMITTED") {
      const submitted = await tx.assignmentTarget.findMany({
        where: {
          workspaceId,
          assignmentId: row.id,
          revokedAt: null,
          submission: { is: { currentAttemptId: { not: null } } },
        },
        select: { id: true, individualDueAt: true },
      });
      for (const target of submitted) {
        await tx.assignmentTarget.update({
          where: { id: target.id },
          data: { individualDueAt: due.dueAt, version: { increment: 1 } },
        });
        await tx.assignmentDueChange.create({
          data: {
            workspaceId,
            assignmentId: row.id,
            targetId: target.id,
            kind: "INDIVIDUAL",
            fromDueAt: target.individualDueAt ?? row.dueAt,
            toDueAt: due.dueAt,
            actorId: actor.id,
          },
        });
      }
    }
    const updated = await tx.assignment.update({
      where: { id: row.id },
      data: {
        currentRevisionId: draft.id,
        draftRevisionId: null,
        searchText: assignmentSearchText(row.code, draft.title),
        ...(due.mode === "CLASS" ? { dueAt: due.dueAt } : {}),
        version: { increment: 1 },
      },
      select: { version: true },
    });
    const major = input.changeKind === "MAJOR";
    const targets = major
      ? await tx.assignmentTarget.findMany({
          where: { workspaceId, assignmentId: row.id, revokedAt: null },
          select: { id: true },
        })
      : [];
    await recordM05(tx, {
      event: M05_EVENTS.assignmentRevised,
      actorId: actor.id,
      workspaceId,
      requestId: actor.requestId,
      targetType: "Assignment",
      targetId: row.id,
      after: {
        number: draft.number,
        changeKind: input.changeKind,
        due: due.mode,
      },
      outbox: {
        dedupeKey: draft.id,
        payload: {
          classId: row.classId,
          assignmentId: row.id,
          revisionId: draft.id,
          changeKind: input.changeKind,
          targetIds: targets.map((target) => target.id),
        },
      },
    });
    await signalAssignment(tx, row.id, "assignments_changed");
    return { id: row.id, version: updated.version, number: draft.number };
  });
}

// ---------------------------------------------------------------------------
// Hạn và cài đặt
// ---------------------------------------------------------------------------

/** Đổi hạn chung (8.4). Muốn dừng nhận bài thì dùng Đóng, không đặt hạn lùi. */
export async function changeAssignmentDue(
  actor: M02Actor,
  assignmentId: string,
  rawInput: unknown,
) {
  const input = assignmentDueSchema.parse(rawInput);
  return command(actor, assignmentId, async (scope, row) => {
    const { tx, workspaceId } = scope;
    assertClassOpen(row.classroom.status);
    if (row.status !== "PUBLISHED") throw m05Error("ASSIGNMENT_NOT_OPEN");
    assertExpected(row.version, input.expectedVersion);
    const dueChanged = !sameTime(input.dueAt, row.dueAt);
    const allowLate = input.allowLate ?? row.allowLate;
    if (!dueChanged && allowLate === row.allowLate)
      return { version: row.version, dueAt: row.dueAt, allowLate };
    if (dueChanged) {
      await assertFuture(scope, input.dueAt);
      await writeClassDue(scope, actor, row, input.dueAt, input.reason);
    }
    const updated = await tx.assignment.update({
      where: { id: row.id },
      data: { dueAt: input.dueAt, allowLate, version: { increment: 1 } },
      select: { version: true, dueAt: true, allowLate: true },
    });
    await recordM05(tx, {
      event: dueChanged ? M05_EVENTS.dueChanged : M05_EVENTS.assignmentUpdated,
      actorId: actor.id,
      workspaceId,
      requestId: actor.requestId,
      targetType: "Assignment",
      targetId: row.id,
      ...(input.reason ? { reason: input.reason } : {}),
      before: { dueAt: iso(row.dueAt), allowLate: row.allowLate },
      after: { dueAt: iso(updated.dueAt), allowLate: updated.allowLate },
      ...(dueChanged
        ? {
            outbox: {
              dedupeKey: `${row.id}:${updated.version}`,
              payload: {
                classId: row.classId,
                assignmentId: row.id,
                targetIds: await pendingTargets(scope, row.id, {
                  followsClassDue: true,
                }),
                dueAt: iso(updated.dueAt),
              },
            },
          }
        : {}),
    });
    await signalAssignment(tx, row.id, "assignments_changed");
    return updated;
  });
}

/** Đổi loại, hình thức nộp, gắn/gỡ buổi của bài đã công bố (ASSIGNMENT-022). */
export async function updateAssignmentSettings(
  actor: M02Actor,
  assignmentId: string,
  rawInput: unknown,
) {
  const input = assignmentSettingsSchema.parse(rawInput);
  return command(actor, assignmentId, async (scope, row) => {
    const { tx, workspaceId } = scope;
    assertClassOpen(row.classroom.status);
    if (row.status === "WITHDRAWN") throw m05Error("ASSIGNMENT_STATE_INVALID");
    assertExpected(row.version, input.expectedVersion);
    if (input.lessonId && input.lessonId !== row.lessonId)
      await assertLesson(scope, row.classId, input.lessonId, row.id);
    const updated = await tx.assignment.update({
      where: { id: row.id },
      data: {
        ...(input.kind ? { kind: input.kind } : {}),
        ...(input.allowedForms ? { allowedForms: input.allowedForms } : {}),
        ...(input.lessonId !== undefined ? { lessonId: input.lessonId } : {}),
        version: { increment: 1 },
      },
      select: { version: true },
    });
    await recordM05(tx, {
      event: M05_EVENTS.assignmentUpdated,
      actorId: actor.id,
      workspaceId,
      requestId: actor.requestId,
      targetType: "Assignment",
      targetId: row.id,
      before: {
        kind: row.kind,
        lessonId: row.lessonId,
        allowedForms: row.allowedForms,
      },
      after: {
        kind: input.kind ?? row.kind,
        lessonId: input.lessonId === undefined ? row.lessonId : input.lessonId,
        allowedForms: input.allowedForms ?? row.allowedForms,
      },
    });
    await signalAssignment(tx, row.id, "assignments_changed", {
      teacherOnly: row.status === "DRAFT",
    });
    return updated;
  });
}

// ---------------------------------------------------------------------------
// Đóng, mở lại, thu hồi (8.8)
// ---------------------------------------------------------------------------

export async function closeAssignment(
  actor: M02Actor,
  assignmentId: string,
  rawInput: unknown,
) {
  const input = assignmentVersionSchema.parse(rawInput);
  return command(actor, assignmentId, async ({ tx, workspaceId }, row) => {
    if (row.status !== "PUBLISHED") throw m05Error("ASSIGNMENT_NOT_OPEN");
    assertExpected(row.version, input.expectedVersion);
    const now = await dbNow(tx);
    const updated = await tx.assignment.update({
      where: { id: row.id },
      data: {
        status: "CLOSED",
        closedAt: now,
        closeReason: "MANUAL",
        version: { increment: 1 },
      },
      select: { version: true },
    });
    await recordM05(tx, {
      event: M05_EVENTS.assignmentClosed,
      actorId: actor.id,
      workspaceId,
      requestId: actor.requestId,
      targetType: "Assignment",
      targetId: row.id,
      after: { closeReason: "MANUAL" },
    });
    await signalAssignment(tx, row.id, "assignments_changed");
    return updated;
  });
}

/** Mở lại nhận bài: luôn kèm hạn mới hoặc không hạn; không giao thêm ai. */
export async function reopenAssignment(
  actor: M02Actor,
  assignmentId: string,
  rawInput: unknown,
) {
  const input = assignmentReopenSchema.parse(rawInput);
  return command(actor, assignmentId, async (scope, row) => {
    const { tx, workspaceId } = scope;
    assertClassOpen(row.classroom.status);
    if (row.status !== "CLOSED") throw m05Error("ASSIGNMENT_STATE_INVALID");
    assertExpected(row.version, input.expectedVersion);
    await assertFuture(scope, input.dueAt);
    const dueChanged = !sameTime(input.dueAt, row.dueAt);
    if (dueChanged) await writeClassDue(scope, actor, row, input.dueAt, "");
    const updated = await tx.assignment.update({
      where: { id: row.id },
      data: {
        status: "PUBLISHED",
        closedAt: null,
        closeReason: null,
        dueAt: input.dueAt,
        version: { increment: 1 },
      },
      select: { version: true },
    });
    await recordM05(tx, {
      event: M05_EVENTS.assignmentReopened,
      actorId: actor.id,
      workspaceId,
      requestId: actor.requestId,
      targetType: "Assignment",
      targetId: row.id,
      before: { closeReason: row.closeReason, dueAt: iso(row.dueAt) },
      after: { dueAt: iso(input.dueAt) },
      ...(dueChanged
        ? {
            outbox: {
              dedupeKey: `${row.id}:${updated.version}`,
              payload: {
                classId: row.classId,
                assignmentId: row.id,
                targetIds: await pendingTargets(scope, row.id, {
                  followsClassDue: true,
                }),
                dueAt: iso(input.dueAt),
              },
            },
          }
        : {}),
    });
    await signalAssignment(tx, row.id, "assignments_changed");
    return updated;
  });
}

/**
 * Thu hồi (ASSIGNMENT-023), không hoàn tác: người chưa nộp không còn thấy bài,
 * người đã nộp vẫn thấy bài nộp và kết quả của mình. Lớp đã kết thúc vẫn thu hồi
 * được để gỡ bài giao nhầm.
 */
export async function withdrawAssignment(
  actor: M02Actor,
  assignmentId: string,
  rawInput: unknown,
) {
  const input = assignmentWithdrawSchema.parse(rawInput);
  return command(actor, assignmentId, async (scope, row) => {
    const { tx, workspaceId } = scope;
    if (!classAllows("grading", row.classroom.status))
      throw new DomainError("CLASS_STATE_INVALID", undefined, 409);
    if (row.status !== "PUBLISHED" && row.status !== "CLOSED")
      throw m05Error("ASSIGNMENT_STATE_INVALID");
    assertExpected(row.version, input.expectedVersion);
    const targetIds = await pendingTargets(scope, row.id);
    const updated = await tx.assignment.update({
      where: { id: row.id },
      data: {
        status: "WITHDRAWN",
        withdrawnAt: await dbNow(tx),
        withdrawReason: input.reason,
        version: { increment: 1 },
      },
      select: { version: true },
    });
    await recordM05(tx, {
      event: M05_EVENTS.assignmentWithdrawn,
      actorId: actor.id,
      workspaceId,
      requestId: actor.requestId,
      targetType: "Assignment",
      targetId: row.id,
      reason: input.reason,
      before: { status: row.status },
      outbox: {
        dedupeKey: row.id,
        payload: { classId: row.classId, assignmentId: row.id, targetIds },
      },
    });
    await signalAssignment(tx, row.id, "assignments_changed");
    return updated;
  });
}
