import { z } from "zod";
import { classCompleteSchema, classReopenSchema } from "@qllh/domain";
import {
  assertExpectedVersion,
  writeAudit,
  writeOutbox,
} from "../../m01/shared";
import {
  assertSeatAvailable,
  dbNow,
  completionEffectKeys,
  M02_EVENTS,
  m02Error,
  previewCompletionEffects,
  registerCompletionEffect,
  runCompletionEffects,
  runMembershipHooks,
  runReopenEffects,
  teacherTransaction,
  withCapacityLock,
  type M02Actor,
} from "../shared";

const commandSchema = z.object({ expectedVersion: z.number().int().min(0) });
const idSchema = z.string().min(1);

registerCompletionEffect({
  key: "m02.membership-snapshot",
  async onComplete({ tx, workspaceId, classId, mode, now, actorId }) {
    const members = await tx.membership.findMany({
      where: { workspaceId, classId, status: { in: ["ACTIVE", "PAUSED"] } },
    });
    for (const member of members) {
      await tx.membership.update({
        where: { id: member.id },
        data: {
          status: "COMPLETED",
          keepSeat: false,
          endedAt: now,
          completionMode: mode,
          version: { increment: 1 },
        },
      });
      await tx.membershipChange.create({
        data: {
          workspaceId,
          membershipId: member.id,
          fromStatus: member.status,
          toStatus: "COMPLETED",
          source: "CLASS_COMPLETION",
          effectiveAt: now,
          actorId,
        },
      });
      await tx.completionSnapshot.create({
        data: { workspaceId, membershipId: member.id, completedAt: now, mode },
      });
    }
  },
  async onReopen({ tx, workspaceId, membershipIds, now, actorId, reason }) {
    for (const id of membershipIds) {
      await tx.membership.update({
        where: { id },
        data: {
          status: "ACTIVE",
          endedAt: null,
          completionMode: null,
          version: { increment: 1 },
        },
      });
      await tx.membershipChange.create({
        data: {
          workspaceId,
          membershipId: id,
          fromStatus: "COMPLETED",
          toStatus: "ACTIVE",
          source: "CLASS_REOPEN",
          effectiveAt: now,
          actorId,
          reason,
        },
      });
    }
  },
});

async function event(
  tx: Parameters<typeof writeAudit>[0],
  actor: M02Actor,
  workspaceId: string,
  type: (typeof M02_EVENTS)[keyof typeof M02_EVENTS],
  row: { id: string; version: number; code: string; status: string },
) {
  await writeAudit(tx, {
    actorId: actor.id,
    action: type,
    targetType: "Classroom",
    targetId: row.id,
    workspaceId,
    after: { code: row.code, status: row.status, version: row.version },
    requestId: actor.requestId,
  });
  await writeOutbox(tx, {
    type,
    dedupeKey: `${type}:${row.id}:${row.version}`,
    payload: { workspaceId, classId: row.id, version: row.version },
  });
}

export async function completionPreview(actor: M02Actor, classId: string) {
  idSchema.parse(classId);
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const row = await tx.classroom.findFirst({
        where: { workspaceId, id: classId },
      });
      if (!row) throw m02Error("CLASS_NOT_FOUND", undefined, 404);
      const now = await dbNow(tx);
      const [applications, invitations, holds, memberships] = await Promise.all(
        [
          tx.application.count({
            where: {
              workspaceId,
              classId,
              status: {
                in: ["UNVERIFIED", "PENDING", "WAITLISTED", "INVITED"],
              },
            },
          }),
          tx.invitation.count({
            where: { workspaceId, classId, status: "PENDING" },
          }),
          tx.seatHold.count({
            where: { workspaceId, classId, status: "HELD" },
          }),
          tx.membership.count({
            where: {
              workspaceId,
              classId,
              status: { in: ["ACTIVE", "PAUSED"] },
            },
          }),
        ],
      );
      return {
        classId,
        version: row.version,
        applications,
        invitations,
        holds,
        memberships,
        effects: completionEffectKeys(),
        // Cảnh báo của các milestone sau (không chặn kết thúc lớp).
        warnings: await previewCompletionEffects({
          tx,
          workspaceId,
          classId,
          now,
        }),
      };
    },
  );
}

export async function completeClass(
  actor: M02Actor,
  classId: string,
  rawInput: unknown,
) {
  idSchema.parse(classId);
  const input = classCompleteSchema.parse(rawInput);
  return teacherTransaction(actor, { write: true }, ({ tx, workspaceId }) =>
    withCapacityLock(tx, { workspaceId, classIds: [classId] }, async (lock) => {
      const current = await tx.classroom.findFirst({
        where: { workspaceId, id: classId },
      });
      if (!current) throw m02Error("CLASS_NOT_FOUND", undefined, 404);
      assertExpectedVersion(current.version, input.expectedVersion);
      if (current.status !== "ACTIVE") throw m02Error("CLASS_STATE_INVALID");
      await tx.invitation.updateMany({
        where: { workspaceId, classId, status: "PENDING" },
        data: {
          status: "REVOKED",
          endedAt: lock.now,
          endReason: "CLASS_COMPLETED",
          version: { increment: 1 },
        },
      });
      await tx.seatHold.updateMany({
        where: { workspaceId, classId, status: "HELD" },
        data: { status: "RELEASED", endedAt: lock.now },
      });
      await tx.application.updateMany({
        where: {
          workspaceId,
          classId,
          status: { in: ["UNVERIFIED", "PENDING", "WAITLISTED", "INVITED"] },
        },
        data: {
          status: "CANCELLED",
          reviewedAt: lock.now,
          publicReason: "CLASS_COMPLETED",
          version: { increment: 1 },
        },
      });
      await tx.waitlistEntry.updateMany({
        where: { workspaceId, classId, status: { in: ["WAITING", "INVITED"] } },
        data: { status: "CANCELLED", endedAt: lock.now },
      });
      const row = await tx.classroom.update({
        where: { id: classId },
        data: {
          status: "COMPLETED",
          admissionStatus: "CLOSED",
          completedAt: lock.now,
          completionMode: input.completionMode,
          version: { increment: 1 },
        },
      });
      await runCompletionEffects({
        tx,
        workspaceId,
        classId,
        mode: input.completionMode,
        now: lock.now,
        actorId: actor.id,
        requestId: actor.requestId,
      });
      await tx.workspaceUsage.update({
        where: { workspaceId },
        data: { classCount: { decrement: 1 } },
      });
      await event(tx, actor, workspaceId, M02_EVENTS.classCompleted, row);
      return {
        id: row.id,
        code: row.code,
        status: row.status,
        version: row.version,
      };
    }),
  );
}

export async function reopenClass(
  actor: M02Actor,
  classId: string,
  rawInput: unknown,
) {
  idSchema.parse(classId);
  const input = classReopenSchema.parse(rawInput);
  if (new Set(input.membershipIds).size !== input.membershipIds.length)
    throw m02Error("CLASS_STATE_INVALID", undefined, 400);
  return teacherTransaction(actor, { write: true }, ({ tx, workspaceId }) =>
    withCapacityLock(tx, { workspaceId, classIds: [classId] }, async (lock) => {
      const current = await tx.classroom.findFirst({
        where: { workspaceId, id: classId },
      });
      if (!current) throw m02Error("CLASS_NOT_FOUND", undefined, 404);
      assertExpectedVersion(current.version, input.expectedVersion);
      if (current.status !== "COMPLETED") throw m02Error("CLASS_STATE_INVALID");
      const limit = await tx.workspaceLimit.findUnique({
        where: { workspaceId },
      });
      const usage = await tx.workspaceUsage.updateMany({
        where: { workspaceId, classCount: { lt: limit?.classLimit ?? 50 } },
        data: { classCount: { increment: 1 } },
      });
      if (!usage.count) throw m02Error("CLASS_LIMIT_REACHED");
      const members = await tx.membership.findMany({
        where: {
          workspaceId,
          classId,
          id: { in: input.membershipIds },
          status: "COMPLETED",
        },
        include: { student: true },
      });
      if (members.length !== input.membershipIds.length)
        throw m02Error("CLASS_STATE_INVALID");
      const row = await tx.classroom.update({
        where: { id: classId },
        data: {
          status: "ACTIVE",
          admissionStatus: "CLOSED",
          completedAt: null,
          completionMode: null,
          version: { increment: 1 },
        },
      });
      for (const member of members) {
        if (!member.student.userId) throw m02Error("PROFILE_INCOMPLETE");
        const user = await tx.user.findFirst({
          where: { id: member.student.userId },
          select: { status: true, role: true },
        });
        if (!user || user.status !== "ACTIVE" || user.role !== "STUDENT")
          throw m02Error("ROLE_NOT_ELIGIBLE");
        await assertSeatAvailable(
          tx,
          {
            ...lock,
            classes: new Map([
              [classId, { ...lock.classes.get(classId)!, status: "ACTIVE" }],
            ]),
          },
          { classId, personKey: `u:${member.student.userId}` },
        );
        // Kiểm tra từng người phải thấy người vừa được khôi phục, không vượt sức chứa.
        await tx.membership.update({
          where: { id: member.id },
          data: { status: "ACTIVE" },
        });
      }
      await runReopenEffects({
        tx,
        workspaceId,
        classId,
        membershipIds: input.membershipIds,
        reason: input.reason,
        now: lock.now,
        actorId: actor.id,
        requestId: actor.requestId,
      });
      for (const member of members)
        await runMembershipHooks({
          tx,
          workspaceId,
          classId,
          membershipId: member.id,
          reason: "RETURNED",
          now: lock.now,
          actorId: actor.id,
          requestId: actor.requestId,
        });
      await event(tx, actor, workspaceId, M02_EVENTS.classReopened, row);
      return {
        id: row.id,
        code: row.code,
        status: row.status,
        version: row.version,
      };
    }),
  );
}

export async function archiveClass(
  actor: M02Actor,
  classId: string,
  rawInput: unknown,
) {
  idSchema.parse(classId);
  const input = commandSchema.parse(rawInput);
  return teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      const current = await tx.classroom.findFirst({
        where: { workspaceId, id: classId },
      });
      if (!current) throw m02Error("CLASS_NOT_FOUND", undefined, 404);
      assertExpectedVersion(current.version, input.expectedVersion);
      if (current.status !== "COMPLETED") throw m02Error("CLASS_STATE_INVALID");
      const row = await tx.classroom.update({
        where: { id: classId },
        data: {
          status: "ARCHIVED",
          archivedAt: await dbNow(tx),
          version: { increment: 1 },
        },
      });
      await event(tx, actor, workspaceId, M02_EVENTS.classArchived, row);
      return {
        id: row.id,
        code: row.code,
        status: row.status,
        version: row.version,
      };
    },
  );
}

export async function restoreClass(
  actor: M02Actor,
  classId: string,
  rawInput: unknown,
) {
  idSchema.parse(classId);
  const input = commandSchema.parse(rawInput);
  return teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      const current = await tx.classroom.findFirst({
        where: { workspaceId, id: classId },
      });
      if (!current) throw m02Error("CLASS_NOT_FOUND", undefined, 404);
      assertExpectedVersion(current.version, input.expectedVersion);
      if (current.status !== "ARCHIVED") throw m02Error("CLASS_STATE_INVALID");
      const row = await tx.classroom.update({
        where: { id: classId },
        data: {
          status: "COMPLETED",
          archivedAt: null,
          version: { increment: 1 },
        },
      });
      await event(tx, actor, workspaceId, M02_EVENTS.classRestored, row);
      return {
        id: row.id,
        code: row.code,
        status: row.status,
        version: row.version,
      };
    },
  );
}
