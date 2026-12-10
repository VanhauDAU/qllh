import {
  membershipRequestInput,
  membershipReviewInput,
  DomainError,
  instantToLocal,
} from "@qllh/domain";
import { studentTransaction } from "@qllh/database";
import {
  assertExpectedVersion,
  writeAudit,
  writeOutbox,
} from "../../m01/shared";
import { teacherTransaction, type M02Actor } from "../../m02/shared/context";
import { withCapacityLock } from "../../m02/shared/coordinator";
import { memberTransaction, loadMemberState } from "../shared/context";
import { M03_EVENTS } from "../shared/events";
import { m03Error, mapM03UniqueViolation } from "../shared/errors";
import { changeMembershipInLock } from "./membership";
import type { M01Actor } from "../../m01/shared";

export async function listMyMembershipRequests(
  actor: M01Actor & { email: string },
  membershipId: string,
) {
  if (actor.role !== "STUDENT")
    throw new DomainError("FORBIDDEN", undefined, 403);
  return studentTransaction(actor, async (tx) =>
    tx.membershipRequest.findMany({
      where: { membershipId, membership: { student: { userId: actor.id } } },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        kind: true,
        status: true,
        requestedStart: true,
        expectedReturn: true,
        reason: true,
        reviewReason: true,
        version: true,
        createdAt: true,
      },
    }),
  );
}

export async function submitMembershipRequest(
  actor: M01Actor & { email: string },
  membershipId: string,
  raw: unknown,
) {
  const input = membershipRequestInput.parse(raw);
  try {
    return await memberTransaction(actor, membershipId, async (scope) => {
      const { tx, workspaceId } = scope;
      const state = await loadMemberState(scope);
      if (state.workspaceStatus !== "ACTIVE")
        throw new DomainError("WORKSPACE_LOCKED", undefined, 423);
      if (state.classStatus !== "ACTIVE")
        throw m03Error("MEMBERSHIP_STATE_INVALID");
      if (
        input.kind === "RETURN"
          ? state.membership.status !== "PAUSED"
          : state.membership.status !== "ACTIVE" &&
            !(input.kind === "WITHDRAW" && state.membership.status === "PAUSED")
      )
        throw m03Error("MEMBERSHIP_STATE_INVALID");
      const pending = await tx.membershipRequest.findFirst({
        where: { membershipId, status: "PENDING" },
        select: { id: true },
      });
      if (pending) throw m03Error("MEMBERSHIP_REQUEST_PENDING");
      const request = await tx.membershipRequest.create({
        data: {
          workspaceId,
          membershipId,
          kind: input.kind,
          status: "PENDING",
          requestedStart: input.requestedStart
            ? new Date(`${input.requestedStart}T00:00:00.000Z`)
            : null,
          expectedReturn: input.expectedReturn
            ? new Date(`${input.expectedReturn}T00:00:00.000Z`)
            : null,
          reason: input.reason,
          requestedById: actor.id,
        },
      });
      await writeAudit(tx, {
        actorId: actor.id,
        action: M03_EVENTS.membershipRequestSubmitted,
        targetType: "MembershipRequest",
        targetId: request.id,
        workspaceId,
        after: { kind: request.kind, membershipId },
        requestId: actor.requestId,
      });
      await writeOutbox(tx, {
        type: M03_EVENTS.membershipRequestSubmitted,
        dedupeKey: `${M03_EVENTS.membershipRequestSubmitted}:${request.id}`,
        payload: { workspaceId, membershipId, requestId: request.id },
      });
      return {
        id: request.id,
        kind: request.kind,
        status: request.status,
        version: request.version,
      };
    });
  } catch (error) {
    throw mapM03UniqueViolation(error) ?? error;
  }
}

export async function withdrawMyMembershipRequest(
  actor: M01Actor & { email: string },
  membershipId: string,
  requestId: string,
  raw: unknown,
) {
  const { expectedVersion } = membershipReviewInput
    .pick({ expectedVersion: true })
    .parse(raw);
  return memberTransaction(actor, membershipId, async (scope) => {
    const { tx, workspaceId } = scope;
    const state = await loadMemberState(scope);
    if (state.workspaceStatus !== "ACTIVE")
      throw new DomainError("WORKSPACE_LOCKED", undefined, 423);
    const request = await tx.membershipRequest.findFirst({
      where: { id: requestId, membershipId, workspaceId },
    });
    if (!request) throw m03Error("MEMBERSHIP_NOT_FOUND");
    assertExpectedVersion(request.version, expectedVersion);
    if (request.status !== "PENDING")
      throw m03Error("MEMBERSHIP_STATE_INVALID");
    const updated = await tx.membershipRequest.update({
      where: { id: requestId },
      data: { status: "WITHDRAWN", version: { increment: 1 } },
    });
    await writeAudit(tx, {
      actorId: actor.id,
      action: M03_EVENTS.membershipRequestWithdrawn,
      targetType: "MembershipRequest",
      targetId: requestId,
      workspaceId,
      after: { status: updated.status },
      requestId: actor.requestId,
    });
    await writeOutbox(tx, {
      type: M03_EVENTS.membershipRequestWithdrawn,
      dedupeKey: `${M03_EVENTS.membershipRequestWithdrawn}:${requestId}:${updated.version}`,
      payload: { workspaceId, membershipId, requestId },
    });
    return { id: updated.id, status: updated.status, version: updated.version };
  });
}

/** Số yêu cầu đã xử lý xong hiện kèm (yêu cầu đang chờ luôn hiện đủ). */
const DECIDED_REQUEST_LIMIT = 100;

/**
 * Yêu cầu đang chờ được lấy đủ (mỗi membership tối đa một yêu cầu PENDING —
 * partial unique), chỉ lịch sử đã xử lý mới giới hạn. Trước đây cả hai bị cắt
 * chung ở 100 dòng mới nhất nên yêu cầu chờ lâu có thể biến mất khỏi danh sách
 * và số đếm ở trang Tổng quan.
 */
export async function listMembershipRequests(actor: M02Actor) {
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const include = {
        membership: {
          select: {
            status: true,
            version: true,
            student: {
              select: {
                id: true,
                code: true,
                user: { select: { name: true } },
              },
            },
            classroom: { select: { id: true, code: true, name: true } },
          },
        },
      } as const;
      const [pending, decided] = await Promise.all([
        tx.membershipRequest.findMany({
          where: { workspaceId, status: "PENDING" },
          orderBy: { createdAt: "desc" },
          include,
        }),
        tx.membershipRequest.findMany({
          where: { workspaceId, status: { not: "PENDING" } },
          orderBy: { createdAt: "desc" },
          take: DECIDED_REQUEST_LIMIT,
          include,
        }),
      ]);
      return [...pending, ...decided].sort(
        (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
      );
    },
  );
}

export async function reviewMembershipRequest(
  actor: M02Actor,
  requestId: string,
  decision: "APPROVE" | "REJECT",
  raw: unknown,
) {
  const input = membershipReviewInput.parse(raw);
  return teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      const found = await tx.membershipRequest.findFirst({
        where: { id: requestId, workspaceId },
        select: {
          membershipId: true,
          membership: { select: { classId: true } },
        },
      });
      if (!found) throw m03Error("MEMBERSHIP_NOT_FOUND");
      return withCapacityLock(
        tx,
        { workspaceId, classIds: [found.membership.classId] },
        async (lock) => {
          const request = await tx.membershipRequest.findFirst({
            where: { id: requestId, workspaceId },
          });
          if (!request) throw m03Error("MEMBERSHIP_NOT_FOUND");
          assertExpectedVersion(request.version, input.expectedVersion);
          if (request.status !== "PENDING")
            throw m03Error("MEMBERSHIP_STATE_INVALID");
          if (decision === "APPROVE") {
            const member = await tx.membership.findFirst({
              where: { id: request.membershipId },
              select: { version: true },
            });
            if (!member) throw m03Error("MEMBERSHIP_NOT_FOUND");
            await changeMembershipInLock(
              tx,
              lock,
              request.membershipId,
              request.kind,
              {
                expectedVersion: member.version,
                reason: input.reviewReason,
                keepSeat: input.keepSeat,
                effectiveDate:
                  request.requestedStart?.toISOString().slice(0, 10) ??
                  instantToLocal(
                    lock.now,
                    (
                      await tx.classroom.findFirstOrThrow({
                        where: { id: found.membership.classId },
                        select: { timezone: true },
                      })
                    ).timezone,
                  ).date,
                expectedReturn: request.expectedReturn
                  ?.toISOString()
                  .slice(0, 10),
                confirmed: true,
              },
              {
                actorId: actor.id,
                requestId: actor.requestId,
                requestIdToApprove: requestId,
              },
            );
          }
          const status = decision === "APPROVE" ? "APPROVED" : "REJECTED";
          const updated = await tx.membershipRequest.update({
            where: { id: requestId },
            data: {
              status,
              reviewReason: input.reviewReason,
              reviewedById: actor.id,
              reviewedAt: lock.now,
              version: { increment: 1 },
            },
          });
          const event =
            decision === "APPROVE"
              ? M03_EVENTS.membershipRequestApproved
              : M03_EVENTS.membershipRequestRejected;
          await writeAudit(tx, {
            actorId: actor.id,
            action: event,
            targetType: "MembershipRequest",
            targetId: requestId,
            workspaceId,
            after: { status },
            reason: input.reviewReason,
            requestId: actor.requestId,
          });
          await writeOutbox(tx, {
            type: event,
            dedupeKey: `${event}:${requestId}:${updated.version}`,
            payload: {
              workspaceId,
              membershipId: request.membershipId,
              requestId,
            },
          });
          return {
            id: updated.id,
            status: updated.status,
            version: updated.version,
          };
        },
      );
    },
  );
}
