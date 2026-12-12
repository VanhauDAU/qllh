/**
 * Công bố và hẹn giờ (thiết kế 8.2). `publishIn` là đường duy nhất đưa bài tới
 * học viên, dùng chung cho nút Công bố và job hẹn giờ: kiểm lại mọi điều kiện
 * rồi mới tạo đối tượng giao, tất cả trong một transaction.
 */
import { systemTransaction } from "@qllh/database";
import {
  assignmentScheduleSchema,
  assignmentVersionSchema,
  classAllows,
  DomainError,
  M05_EVENTS,
  publishIssues,
  type AssignmentIssue,
} from "@qllh/domain";
import { createId } from "../../m01/shared";
import type { M02Actor } from "../../m02/shared";
import { lockLibrary } from "../../m04/library/common";
import {
  dbNow,
  lockAssignment,
  m05SystemWorkspaceTransaction,
  teacherTransaction,
  workspaceIsActive,
} from "../shared/context";
import { m05Error, withM05Errors } from "../shared/errors";
import { recordM05 } from "../shared/events";
import { signalAssignment } from "../shared/signals";
import {
  assertExpected,
  assignmentLimits,
  contentFacts,
  revisionFiles,
  type Doer,
  type Scope,
} from "./common";

type Locked = Awaited<ReturnType<typeof lockAssignment>>;

/** Học viên sẽ nhận bài: cả lớp đang học, hoặc người đã chọn còn đang học. */
async function recipients({ tx, workspaceId }: Scope, row: Locked) {
  const rows = await tx.membership.findMany({
    where: {
      workspaceId,
      classId: row.classId,
      status: "ACTIVE",
      ...(row.scope === "INDIVIDUAL"
        ? { id: { in: row.draftMembershipIds } }
        : {}),
    },
    select: { id: true },
    orderBy: { id: "asc" },
  });
  return rows.map((member) => member.id);
}

/** Lý do chưa công bố được (rỗng = được) và danh sách người nhận. */
async function inspect(scope: Scope, row: Locked, publishAt: Date | null) {
  const { tx, workspaceId } = scope;
  // Không cho tài liệu vào thùng rác giữa lúc kiểm và lúc công bố.
  await lockLibrary(tx, workspaceId);
  const revision = await tx.assignmentRevision.findFirst({
    where: { id: row.draftRevisionId ?? "", workspaceId },
  });
  if (!revision) throw m05Error("ASSIGNMENT_NOT_FOUND");
  const [files, limits, membershipIds, now] = [
    await revisionFiles(scope, revision.id),
    await assignmentLimits(tx),
    await recipients(scope, row),
    await dbNow(tx),
  ];
  const issues = publishIssues(
    {
      ...contentFacts(revision, files),
      classStatus: row.classroom.status,
      scope: row.scope,
      activeStudents: membershipIds.length,
      allowedForms: row.allowedForms,
      dueAt: row.dueAt,
      publishAt,
    },
    limits,
    now,
  );
  return { issues, membershipIds, now, revision };
}

const notPublishable = (issues: AssignmentIssue[]) =>
  m05Error("ASSIGNMENT_NOT_PUBLISHABLE", { issues });

/** Công bố bài đã khóa; gọi trong transaction của giáo viên hoặc worker. */
async function publishIn(scope: Scope, doer: Doer, row: Locked) {
  const { tx, workspaceId } = scope;
  if (row.status !== "DRAFT") throw m05Error("ASSIGNMENT_ALREADY_PUBLISHED");
  const { issues, membershipIds, now, revision } = await inspect(
    scope,
    row,
    null,
  );
  if (issues.length) throw notPublishable(issues);
  const publisherId = doer.actorId ?? row.scheduledById ?? row.createdById;
  await tx.assignmentRevision.update({
    where: { id: revision.id },
    data: {
      title: revision.title.trim(),
      publishedAt: now,
      publishedById: publisherId,
    },
  });
  const updated = await tx.assignment.update({
    where: { id: row.id },
    data: {
      status: "PUBLISHED",
      publishedAt: now,
      currentRevisionId: revision.id,
      draftRevisionId: null,
      draftMembershipIds: [],
      scheduledPublishAt: null,
      scheduledById: null,
      publishFailedAt: null,
      version: { increment: 1 },
    },
    select: { version: true },
  });
  const targets = membershipIds.map((membershipId) => ({
    id: createId(),
    workspaceId,
    assignmentId: row.id,
    membershipId,
    source:
      row.scope === "INDIVIDUAL"
        ? ("INDIVIDUAL" as const)
        : ("PUBLISH" as const),
    assignedAt: now,
  }));
  if (targets.length)
    await tx.assignmentTarget.createMany({
      data: targets,
      skipDuplicates: true,
    });
  await recordM05(tx, {
    event: M05_EVENTS.assignmentPublished,
    actorId: doer.actorId,
    workspaceId,
    requestId: doer.requestId,
    targetType: "Assignment",
    targetId: row.id,
    after: {
      students: targets.length,
      scheduled: row.scheduledPublishAt !== null,
      dueAt: row.dueAt?.toISOString() ?? null,
    },
    outbox: {
      dedupeKey: row.id,
      payload: {
        classId: row.classId,
        assignmentId: row.id,
        targetIds: targets.map((target) => target.id),
        notify: row.notifyOnPublish,
      },
    },
  });
  await signalAssignment(tx, row.id, "assignments_changed");
  return { id: row.id, version: updated.version, students: targets.length };
}

export async function publishAssignment(
  actor: M02Actor,
  assignmentId: string,
  rawInput: unknown,
) {
  const input = assignmentVersionSchema.parse(rawInput);
  return withM05Errors(() =>
    teacherTransaction(actor, { write: true }, async ({ tx, workspaceId }) => {
      const scope = { tx, workspaceId };
      const row = await lockAssignment(scope, assignmentId);
      // Bấm hai lần: lần sau báo đã công bố, không báo lệch phiên bản.
      if (row.status !== "DRAFT")
        throw m05Error("ASSIGNMENT_ALREADY_PUBLISHED");
      assertExpected(row.version, input.expectedVersion);
      return publishIn(
        scope,
        { actorId: actor.id, requestId: actor.requestId },
        row,
      );
    }),
  );
}

// ---------------------------------------------------------------------------
// Hẹn giờ
// ---------------------------------------------------------------------------

/** Hẹn công bố: kiểm như công bố thật để giáo viên biết ngay còn thiếu gì. */
export async function scheduleAssignment(
  actor: M02Actor,
  assignmentId: string,
  rawInput: unknown,
) {
  const input = assignmentScheduleSchema.parse(rawInput);
  return withM05Errors(() =>
    teacherTransaction(actor, { write: true }, async ({ tx, workspaceId }) => {
      const scope = { tx, workspaceId };
      const row = await lockAssignment(scope, assignmentId);
      if (row.status !== "DRAFT")
        throw m05Error("ASSIGNMENT_ALREADY_PUBLISHED");
      assertExpected(row.version, input.expectedVersion);
      const { issues } = await inspect(scope, row, input.publishAt);
      if (issues.length) throw notPublishable(issues);
      const updated = await tx.assignment.update({
        where: { id: row.id },
        data: {
          scheduledPublishAt: input.publishAt,
          scheduledById: actor.id,
          publishFailedAt: null,
          version: { increment: 1 },
        },
        select: { version: true, scheduledPublishAt: true },
      });
      await recordM05(tx, {
        event: M05_EVENTS.assignmentScheduled,
        actorId: actor.id,
        workspaceId,
        requestId: actor.requestId,
        targetType: "Assignment",
        targetId: row.id,
        after: { publishAt: input.publishAt.toISOString() },
      });
      await signalAssignment(tx, row.id, "assignments_changed", {
        teacherOnly: true,
      });
      return updated;
    }),
  );
}

export async function unscheduleAssignment(
  actor: M02Actor,
  assignmentId: string,
  rawInput: unknown,
) {
  const input = assignmentVersionSchema.parse(rawInput);
  return withM05Errors(() =>
    teacherTransaction(actor, { write: true }, async ({ tx, workspaceId }) => {
      const row = await lockAssignment({ tx, workspaceId }, assignmentId);
      if (row.status !== "DRAFT")
        throw m05Error("ASSIGNMENT_ALREADY_PUBLISHED");
      assertExpected(row.version, input.expectedVersion);
      if (!row.scheduledPublishAt) return { version: row.version };
      const updated = await tx.assignment.update({
        where: { id: row.id },
        data: {
          scheduledPublishAt: null,
          scheduledById: null,
          version: { increment: 1 },
        },
        select: { version: true },
      });
      await recordM05(tx, {
        event: M05_EVENTS.assignmentUnscheduled,
        actorId: actor.id,
        workspaceId,
        requestId: actor.requestId,
        targetType: "Assignment",
        targetId: row.id,
        before: { publishAt: row.scheduledPublishAt.toISOString() },
      });
      await signalAssignment(tx, row.id, "assignments_changed", {
        teacherOnly: true,
      });
      return updated;
    }),
  );
}

/** Hàng đợi M05; `backend/scripts/init.ts` tạo sẵn. */
export const M05_QUEUES = {
  assignmentPublish: "m05-assignment-publish",
  reminders: "m05-reminders",
} as const;

const PUBLISH_BATCH = 100;

/**
 * Mọi bài tới giờ. Lượt quét xuyên workspace không đọc được trạng thái
 * Workspace, nên lấy hết theo trang: bài của workspace bị khóa không chiếm chỗ
 * của workspace khác.
 */
async function dueAssignments(requestId: string) {
  const due: Array<{ id: string; workspaceId: string }> = [];
  for (;;) {
    const page = await systemTransaction(requestId, async (tx) =>
      tx.assignment.findMany({
        where: {
          status: "DRAFT",
          scheduledPublishAt: { lte: await dbNow(tx) },
          ...(due.length ? { id: { gt: due.at(-1)!.id } } : {}),
        },
        select: { id: true, workspaceId: true },
        orderBy: { id: "asc" },
        take: PUBLISH_BATCH,
      }),
    );
    due.push(...page);
    if (page.length < PUBLISH_BATCH) return due;
  }
}

/**
 * Job mỗi phút: công bố bài đã tới giờ. Mỗi bài một transaction riêng; không đủ
 * điều kiện thì giữ nháp, xóa hẹn và báo giáo viên lý do. Workspace bị khóa thì
 * bỏ qua, mở khóa xong lượt sau mới công bố.
 */
export async function runM05ScheduledPublish(requestId: string) {
  const due = await dueAssignments(requestId);
  const summary = { published: 0, failed: 0, skipped: 0 };
  for (const { id, workspaceId } of due) {
    const doer = { actorId: null, requestId };
    /** null = bài vừa bị đổi (hủy hẹn, đã công bố, chưa tới giờ DB). */
    const claim = async (scope: Scope) => {
      if (!(await workspaceIsActive(scope.tx, workspaceId))) return null;
      const row = await lockAssignment(scope, id);
      const now = await dbNow(scope.tx);
      return row.status === "DRAFT" &&
        row.scheduledPublishAt &&
        row.scheduledPublishAt <= now
        ? row
        : null;
    };
    try {
      const done = await withM05Errors(() =>
        m05SystemWorkspaceTransaction(workspaceId, requestId, async (tx) => {
          const scope = { tx, workspaceId };
          const row = await claim(scope);
          if (!row) return false;
          await publishIn(scope, doer, row);
          return true;
        }),
      );
      summary[done ? "published" : "skipped"] += 1;
    } catch (error) {
      if (!(error instanceof DomainError)) throw error;
      if (error.code === "ASSIGNMENT_NOT_FOUND") {
        summary.skipped += 1;
        continue;
      }
      const issues = (error.details?.issues ?? [error.code]) as string[];
      const failed = await m05SystemWorkspaceTransaction(
        workspaceId,
        requestId,
        async (tx) => {
          const row = await claim({ tx, workspaceId });
          if (!row) return false;
          await cancelSchedule({ tx, workspaceId }, doer, row, issues);
          return true;
        },
      );
      summary[failed ? "failed" : "skipped"] += 1;
    }
  }
  return summary;
}

async function cancelSchedule(
  { tx, workspaceId }: Scope,
  doer: Doer,
  row: Locked,
  reasons: string[],
) {
  const updated = await tx.assignment.update({
    where: { id: row.id },
    data: {
      scheduledPublishAt: null,
      scheduledById: null,
      publishFailedAt: await dbNow(tx),
      version: { increment: 1 },
    },
    select: { version: true },
  });
  await recordM05(tx, {
    event: M05_EVENTS.assignmentPublishFailed,
    actorId: doer.actorId,
    workspaceId,
    requestId: doer.requestId,
    targetType: "Assignment",
    targetId: row.id,
    after: { reasons },
    outbox: {
      dedupeKey: `${row.id}:${updated.version}`,
      payload: { classId: row.classId, assignmentId: row.id, reasons },
    },
  });
  await signalAssignment(tx, row.id, "assignments_changed", {
    teacherOnly: true,
  });
}

/** Lớp còn nhận thao tác bài tập không (dùng cho DTO). */
export const assignmentsWritable = (classStatus: string) =>
  classAllows("assignments", classStatus);
