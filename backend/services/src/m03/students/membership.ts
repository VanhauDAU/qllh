import type { Prisma } from "@qllh/database";
import {
  DomainError,
  membershipPauseInput,
  membershipReturnInput,
  membershipWithdrawInput,
  startOfLocalDay,
  instantToLocal,
  localDaysBetween,
} from "@qllh/domain";
import {
  assertExpectedVersion,
  writeAudit,
  writeOutbox,
} from "../../m01/shared";
import { teacherTransaction, type M02Actor } from "../../m02/shared/context";
import {
  withCapacityLock,
  type CapacityLock,
} from "../../m02/shared/coordinator";
import { runMembershipHooks } from "../../m02/shared/membership-hooks";
import { assertSeatAvailable } from "../../m02/shared/occupancy";
import { M03_EVENTS } from "../shared/events";
import { m03Error } from "../shared/errors";
import { readM03Setting } from "../shared/settings";

type Action = "PAUSE" | "RETURN" | "WITHDRAW";
type Command = {
  expectedVersion: number;
  reason: string;
  effectiveDate?: string;
  expectedReturn?: string;
  keepSeat?: boolean;
  confirmed?: true;
};
type Context = {
  actorId: string;
  requestId: string;
  requestIdToApprove?: string;
};

export async function changeMembership(
  actor: M02Actor,
  membershipId: string,
  action: Action,
  raw: unknown,
) {
  const input =
    action === "PAUSE"
      ? membershipPauseInput.parse(raw)
      : action === "RETURN"
        ? membershipReturnInput.parse(raw)
        : membershipWithdrawInput.parse(raw);
  return teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      const existing = await tx.membership.findFirst({
        where: { id: membershipId, workspaceId },
        select: { classId: true },
      });
      if (!existing) throw m03Error("MEMBERSHIP_NOT_FOUND");
      return withCapacityLock(
        tx,
        { workspaceId, classIds: [existing.classId] },
        (lock) =>
          changeMembershipInLock(tx, lock, membershipId, action, input, {
            actorId: actor.id,
            requestId: actor.requestId,
          }),
      );
    },
  );
}

export async function changeMembershipInLock(
  tx: Prisma.TransactionClient,
  lock: CapacityLock,
  membershipId: string,
  action: Action,
  input: Command,
  context: Context,
) {
  const workspaceId = lock.workspace.id;
  if (lock.workspace.status !== "ACTIVE")
    throw new DomainError("WORKSPACE_LOCKED", undefined, 423);
  const membership = await tx.membership.findFirst({
    where: { id: membershipId, workspaceId },
    include: {
      classroom: { select: { timezone: true, status: true } },
      student: {
        select: { user: { select: { id: true, status: true, email: true } } },
      },
    },
  });
  if (!membership || !lock.classes.has(membership.classId))
    throw m03Error("MEMBERSHIP_NOT_FOUND");
  assertExpectedVersion(membership.version, input.expectedVersion);
  const expected = action === "RETURN" ? "PAUSED" : "ACTIVE";
  if (action !== "WITHDRAW" && membership.status !== expected)
    throw m03Error("MEMBERSHIP_STATE_INVALID");
  if (
    action === "WITHDRAW" &&
    membership.status !== "ACTIVE" &&
    membership.status !== "PAUSED"
  )
    throw m03Error("MEMBERSHIP_STATE_INVALID");
  if (membership.classroom.status !== "ACTIVE")
    throw m03Error("MEMBERSHIP_STATE_INVALID");
  if (action === "RETURN") {
    if (membership.student.user?.status !== "ACTIVE")
      throw m03Error("MEMBERSHIP_STATE_INVALID");
    if (!membership.keepSeat)
      await assertSeatAvailable(tx, lock, {
        classId: membership.classId,
        personKey: membership.student.user?.id
          ? `u:${membership.student.user.id}`
          : `s:${membership.studentId}`,
      });
  }
  let effectiveAt = lock.now;
  if (action !== "RETURN") {
    if (!input.effectiveDate)
      throw new DomainError("VALIDATION_ERROR", undefined, 400);
    const today = instantToLocal(lock.now, membership.classroom.timezone).date;
    const daysPast = localDaysBetween(input.effectiveDate, today);
    if (daysPast > (await readM03Setting(tx, "attendance.edit_window_days")))
      throw m03Error("PAST_REASON_REQUIRED");
    effectiveAt = startOfLocalDay(
      input.effectiveDate,
      membership.classroom.timezone,
    );
  }
  const nextStatus =
    action === "PAUSE"
      ? "PAUSED"
      : action === "RETURN"
        ? "ACTIVE"
        : "WITHDRAWN";
  const keepSeat = action === "PAUSE" ? input.keepSeat === true : false;
  const updated = await tx.membership.update({
    where: { id: membership.id },
    data: {
      status: nextStatus,
      keepSeat,
      version: { increment: 1 },
      pausedSince: action === "PAUSE" ? effectiveAt : null,
      expectedReturnAt:
        action === "PAUSE" && input.expectedReturn
          ? new Date(`${input.expectedReturn}T00:00:00.000Z`)
          : null,
      endedAt: action === "WITHDRAW" ? effectiveAt : null,
    },
  });
  const event =
    action === "PAUSE"
      ? M03_EVENTS.membershipPaused
      : action === "RETURN"
        ? M03_EVENTS.membershipReturned
        : M03_EVENTS.membershipWithdrawn;
  await tx.membershipChange.create({
    data: {
      workspaceId,
      membershipId,
      fromStatus: membership.status,
      toStatus: nextStatus,
      keepSeat,
      reason: input.reason,
      source: context.requestIdToApprove
        ? "STUDENT_REQUEST"
        : action === "PAUSE"
          ? "TEACHER_PAUSE"
          : action === "RETURN"
            ? "TEACHER_RETURN"
            : "TEACHER_WITHDRAW",
      effectiveAt,
      actorId: context.actorId,
    },
  });
  if (action === "RETURN")
    await runMembershipHooks({
      tx,
      workspaceId,
      classId: membership.classId,
      membershipId,
      reason: "RETURNED",
      now: lock.now,
      actorId: context.actorId,
      requestId: context.requestId,
    });
  if (action === "PAUSE" || action === "WITHDRAW") {
    const absences = await tx.absenceRequest.findMany({
      where: {
        workspaceId,
        membershipId,
        status: { in: ["PENDING", "APPROVED"] },
        lesson: { startsAt: { gte: effectiveAt } },
      },
      select: { id: true, version: true, status: true },
    });
    for (const absence of absences) {
      const changed = await tx.absenceRequest.update({
        where: { id: absence.id },
        data: { status: "CANCELLED", version: { increment: 1 } },
      });
      await tx.absenceRevision.create({
        data: {
          workspaceId,
          requestId: absence.id,
          version: changed.version,
          kind: "CANCELLED",
          snapshot: { status: "CANCELLED" },
          actorId: context.actorId,
        },
      });
      await writeOutbox(tx, {
        type: M03_EVENTS.absenceCancelled,
        dedupeKey: `${M03_EVENTS.absenceCancelled}:${absence.id}:${changed.version}`,
        payload: { workspaceId, membershipId, absenceId: absence.id },
      });
    }
  }
  const pendingRequests = await tx.membershipRequest.findMany({
    where: {
      workspaceId,
      membershipId,
      status: "PENDING",
      ...(context.requestIdToApprove
        ? { id: { not: context.requestIdToApprove } }
        : {}),
    },
  });
  for (const pending of pendingRequests) {
    const approve = pending.kind === action && !context.requestIdToApprove;
    const changed = await tx.membershipRequest.update({
      where: { id: pending.id },
      data: {
        status: approve ? "APPROVED" : "CANCELLED",
        reviewReason: approve ? input.reason : null,
        reviewedById: context.actorId,
        reviewedAt: lock.now,
        version: { increment: 1 },
      },
    });
    const requestEvent = approve
      ? M03_EVENTS.membershipRequestApproved
      : M03_EVENTS.membershipRequestCancelled;
    await writeOutbox(tx, {
      type: requestEvent,
      dedupeKey: `${requestEvent}:${pending.id}:${changed.version}`,
      payload: { workspaceId, membershipId, requestId: pending.id },
    });
  }
  if (
    (action === "PAUSE" && !keepSeat) ||
    (action === "WITHDRAW" &&
      (membership.status === "ACTIVE" || membership.keepSeat))
  ) {
    const waiting = await tx.waitlistEntry.count({
      where: { workspaceId, classId: membership.classId, status: "WAITING" },
    });
    if (waiting > 0)
      await writeOutbox(tx, {
        type: M03_EVENTS.classSeatReleased,
        dedupeKey: `${M03_EVENTS.classSeatReleased}:${membershipId}:${updated.version}`,
        payload: { workspaceId, classId: membership.classId, membershipId },
      });
  }
  await writeAudit(tx, {
    actorId: context.actorId,
    action: event,
    targetType: "Membership",
    targetId: membershipId,
    workspaceId,
    before: { status: membership.status, keepSeat: membership.keepSeat },
    after: {
      status: nextStatus,
      keepSeat,
      effectiveAt: effectiveAt.toISOString(),
      version: updated.version,
    },
    reason: input.reason,
    requestId: context.requestId,
  });
  await writeOutbox(tx, {
    type: event,
    dedupeKey: `${event}:${membershipId}:${updated.version}`,
    payload: {
      workspaceId,
      membershipId,
      classId: membership.classId,
      version: updated.version,
    },
  });
  return {
    id: updated.id,
    status: updated.status,
    keepSeat: updated.keepSeat,
    version: updated.version,
    effectiveAt,
  };
}
