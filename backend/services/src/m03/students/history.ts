import type { Prisma } from "@qllh/database";
import { DomainError } from "@qllh/domain";
import {
  historyPreviewInput,
  historyApplyInput,
  startOfLocalDay,
} from "@qllh/domain";
import {
  assertExpectedVersion,
  writeAudit,
  writeOutbox,
} from "../../m01/shared";
import { teacherTransaction, type M02Actor } from "../../m02/shared/context";
import { withCapacityLock, dbNow } from "../../m02/shared/coordinator";
import {
  assertSeatAvailable,
  workspacePersonCount,
} from "../../m02/shared/occupancy";
import {
  statusAt,
  rosterEligibility,
  episodeWindow,
} from "../shared/eligibility";
import { M03_EVENTS } from "../shared/events";
import { m03Error } from "../shared/errors";

/** Hàm riêng chỉ vô hiệu một thay đổi chưa bị vô hiệu; trigger DB chặn ghi lần hai. */
async function voidPreviousChange(
  tx: Prisma.TransactionClient,
  changeId: string,
  now: Date,
  reason: string,
) {
  const changed = await tx.membershipChange.updateMany({
    where: { id: changeId, voidedAt: null },
    data: { voidedAt: now, voidReason: reason },
  });
  if (changed.count !== 1) throw m03Error("MEMBERSHIP_STATE_INVALID");
}

type Input = {
  changeId: string;
  toStatus: "ACTIVE" | "PAUSED" | "WITHDRAWN" | "COMPLETED" | "TRANSFERRED";
  effectiveDate: string;
  keepSeat: boolean;
};
async function calculate(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  membershipId: string,
  input: Input,
  now: Date,
) {
  const membership = await tx.membership.findFirst({
    where: { workspaceId, id: membershipId },
    include: {
      classroom: { select: { timezone: true } },
      student: { select: { userId: true } },
      changes: { orderBy: [{ effectiveAt: "asc" }, { recordedAt: "asc" }] },
    },
  });
  if (!membership) throw m03Error("MEMBERSHIP_NOT_FOUND");
  const original = membership.changes.find(
    (c) => c.id === input.changeId && c.voidedAt === null,
  );
  if (!original) throw m03Error("MEMBERSHIP_STATE_INVALID");
  const effectiveAt = startOfLocalDay(
    input.effectiveDate,
    membership.classroom.timezone,
  );
  const before = membership.changes.map((c) => ({
    id: c.id,
    membershipId: c.membershipId,
    toStatus: c.toStatus,
    keepSeat: c.keepSeat,
    effectiveAt: c.effectiveAt,
    recordedAt: c.recordedAt,
    voidedAt: c.voidedAt,
  }));
  const after = [
    ...before.map((c) => (c.id === original.id ? { ...c, voidedAt: now } : c)),
    {
      id: `preview:${original.id}`,
      membershipId,
      toStatus: input.toStatus,
      keepSeat: input.keepSeat,
      effectiveAt,
      recordedAt: now,
      voidedAt: null,
    },
  ];
  const lessons = await tx.lesson.findMany({
    where: {
      workspaceId,
      classId: membership.classId,
      status: { in: ["SCHEDULED", "COMPLETED"] },
    },
    select: {
      id: true,
      startsAt: true,
      rosters: {
        where: { membershipId },
        select: {
          id: true,
          eligible: true,
          attendance: { select: { id: true, voidedAt: true } },
        },
      },
    },
  });
  const changes = lessons
    .map((lesson) => ({
      lesson,
      oldEligible: rosterEligibility(before, lesson.startsAt).eligible,
      newEligible: rosterEligibility(after, lesson.startsAt).eligible,
    }))
    .filter((x) => x.oldEligible !== x.newEligible);
  const currentAfter = statusAt(after, now);
  const currentFact = after
    .filter((c) => c.voidedAt === null && c.effectiveAt <= now)
    .sort(
      (a, b) =>
        a.effectiveAt.getTime() - b.effectiveAt.getTime() ||
        a.recordedAt.getTime() - b.recordedAt.getTime() ||
        a.id.localeCompare(b.id),
    )
    .at(-1);
  const nextKeepSeat =
    currentAfter === "PAUSED" && currentFact?.keepSeat === true;
  const oldSeat =
    membership.status === "ACTIVE" ||
    (membership.status === "PAUSED" && membership.keepSeat);
  const newSeat =
    currentAfter === "ACTIVE" || (currentAfter === "PAUSED" && nextKeepSeat);
  const oldPerson =
    membership.status === "ACTIVE" || membership.status === "PAUSED";
  const newPerson = currentAfter === "ACTIVE" || currentAfter === "PAUSED";
  return {
    membership,
    original,
    effectiveAt,
    after,
    changes,
    nextStatus: currentAfter,
    nextKeepSeat,
    occupiedDelta: Number(newSeat) - Number(oldSeat),
    personsDelta: Number(newPerson) - Number(oldPerson),
    affectedLessons: changes.length,
    excludedResults: changes.filter(
      (x) =>
        x.oldEligible &&
        !x.newEligible &&
        x.lesson.rosters.some((r) => r.attendance && !r.attendance.voidedAt),
    ).length,
    addedEligibility: changes.filter((x) => !x.oldEligible && x.newEligible)
      .length,
  };
}
function publicPreview(result: Awaited<ReturnType<typeof calculate>>) {
  return {
    affectedLessons: result.affectedLessons,
    excludedResults: result.excludedResults,
    addedEligibility: result.addedEligibility,
    occupiedDelta: result.occupiedDelta,
    personsDelta: result.personsDelta,
    nextStatus: result.nextStatus,
    effectiveAt: result.effectiveAt.toISOString(),
  };
}
export async function previewMembershipHistory(
  actor: M02Actor,
  membershipId: string,
  raw: unknown,
) {
  const input = historyPreviewInput.parse(raw);
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) =>
      publicPreview(
        await calculate(tx, workspaceId, membershipId, input, await dbNow(tx)),
      ),
  );
}
export async function applyMembershipHistory(
  actor: M02Actor,
  membershipId: string,
  raw: unknown,
) {
  const input = historyApplyInput.parse(raw);
  return teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      const found = await tx.membership.findFirst({
        where: { id: membershipId, workspaceId },
        select: { classId: true },
      });
      if (!found) throw m03Error("MEMBERSHIP_NOT_FOUND");
      return withCapacityLock(
        tx,
        { workspaceId, classIds: [found.classId] },
        async (lock) => {
          const result = await calculate(
            tx,
            workspaceId,
            membershipId,
            input,
            lock.now,
          );
          assertExpectedVersion(
            result.membership.version,
            input.expectedVersion,
          );
          const userId = result.membership.student.userId;
          const personKey = userId
            ? `u:${userId}`
            : `s:${result.membership.studentId}`;
          if (result.occupiedDelta > 0)
            await assertSeatAvailable(tx, lock, {
              classId: result.membership.classId,
              personKey,
            });
          else if (result.personsDelta > 0) {
            const persons = await workspacePersonCount(
              tx,
              workspaceId,
              lock.now,
              personKey,
            );
            if (
              !persons.alreadyCounted &&
              persons.count + 1 > lock.workspace.activeStudentLimit
            )
              throw new DomainError("WORKSPACE_STUDENT_LIMIT", undefined, 409);
          }

          await voidPreviousChange(
            tx,
            result.original.id,
            lock.now,
            input.reason,
          );
          const correction = await tx.membershipChange.create({
            data: {
              workspaceId,
              membershipId,
              fromStatus: result.original.fromStatus,
              toStatus: input.toStatus,
              keepSeat: input.keepSeat,
              reason: input.reason,
              source: "HISTORY_CORRECTION",
              effectiveAt: result.effectiveAt,
              actorId: actor.id,
              correctsId: result.original.id,
            },
          });
          if (result.nextStatus)
            await tx.membership.update({
              where: { id: membershipId },
              data: {
                status: result.nextStatus,
                keepSeat: result.nextKeepSeat,
                endedAt: episodeWindow(result.after).endAt,
                pausedSince:
                  result.nextStatus === "PAUSED"
                    ? (result.after
                        .filter(
                          (c) => c.voidedAt === null && c.toStatus === "PAUSED",
                        )
                        .sort(
                          (a, b) =>
                            b.effectiveAt.getTime() - a.effectiveAt.getTime(),
                        )[0]?.effectiveAt ?? null)
                    : null,
                expectedReturnAt:
                  result.nextStatus === "PAUSED"
                    ? result.membership.expectedReturnAt
                    : null,
                version: { increment: 1 },
              },
            });
          for (const { lesson, newEligible } of result.changes) {
            const prior = lesson.rosters[0];
            if (prior) {
              await tx.attendanceRoster.update({
                where: { id: prior.id },
                data: {
                  eligible: newEligible,
                  ineligibleReason: rosterEligibility(
                    result.after,
                    lesson.startsAt,
                  ).ineligibleReason,
                  asOf: lock.now,
                },
              });
              if (
                !newEligible &&
                prior.attendance &&
                !prior.attendance.voidedAt
              ) {
                const attendance = await tx.attendance.update({
                  where: { id: prior.attendance.id },
                  data: {
                    voidedAt: lock.now,
                    voidReason: input.reason,
                    version: { increment: 1 },
                  },
                });
                await tx.attendanceRevision.create({
                  data: {
                    workspaceId,
                    attendanceId: attendance.id,
                    version: attendance.version,
                    kind: "HISTORY_ADJUSTED",
                    reason: input.reason,
                    actorId: actor.id,
                    before: { eligible: true },
                    after: { eligible: false },
                  },
                });
              }
            } else if (newEligible) {
              await tx.attendanceRoster.create({
                data: {
                  workspaceId,
                  lessonId: lesson.id,
                  membershipId,
                  eligible: true,
                  asOf: lock.now,
                },
              });
            }
          }
          await writeAudit(tx, {
            actorId: actor.id,
            action: M03_EVENTS.membershipHistoryCorrected,
            targetType: "Membership",
            targetId: membershipId,
            workspaceId,
            after: { correctionId: correction.id, ...publicPreview(result) },
            reason: input.reason,
            requestId: actor.requestId,
          });
          await writeOutbox(tx, {
            type: M03_EVENTS.membershipHistoryCorrected,
            dedupeKey: `${M03_EVENTS.membershipHistoryCorrected}:${correction.id}`,
            payload: { workspaceId, membershipId, correctionId: correction.id },
          });
          return { correctionId: correction.id, ...publicPreview(result) };
        },
      );
    },
  );
}
