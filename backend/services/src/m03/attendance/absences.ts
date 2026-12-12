import { Prisma } from "@qllh/database";
import { z } from "zod";
import { studentTransaction } from "@qllh/database";
import {
  withIdempotency,
  writeAudit,
  writeOutbox,
  type IdempotencyGuard,
  type IdempotencyOptions,
} from "../../m01/shared";
import { dbNow } from "../../m02/shared/coordinator";
import { teacherTransaction, type M02Actor } from "../../m02/shared/context";
import type { M01Actor } from "../../m01/shared";
import {
  memberTransaction,
  loadMemberState,
  type MemberScope,
} from "../shared/context";
import { nextAbsenceCode } from "../shared/codes";
import { M03_EVENTS } from "../shared/events";
import { m03Error, mapM03UniqueViolation } from "../shared/errors";
import { memberLessons } from "../shared/projection";
import { readM03Setting } from "../shared/settings";
import { registerLessonHook } from "../shared/lesson-hooks";
import { registerCompletionEffect } from "../../m02/shared/completion";
import { attendanceCorrectionSchema, correctAttendanceRow } from "./recording";

type Tx = Prisma.TransactionClient;
const reason = z.string().trim().min(1).max(1000);
const submit = z.object({
  membershipId: z.string().min(1),
  lessonIds: z.array(z.string().min(1)).min(1).max(20),
  reason,
});
const edit = z.object({
  membershipId: z.string().min(1),
  expectedVersion: z.number().int().min(0),
  reason,
});
const withdraw = edit.pick({ membershipId: true, expectedVersion: true });
const review = z.object({
  expectedVersion: z.number().int().min(0),
  decision: z.enum(["APPROVED", "REJECTED"]),
  reviewNote: z.string().trim().max(1000).optional(),
  rejectReason: reason.optional(),
  reason: reason.optional(),
});
const onBehalf = z.object({
  membershipId: z.string().min(1),
  reason,
  afterStartException: reason.optional(),
});
const disputeInput = z.object({
  membershipId: z.string().min(1),
  attendanceId: z.string().min(1),
  body: reason,
});
/**
 * `changed: true` kèm `correction` = sửa kết quả và đóng đối soát trong một
 * transaction (lý do sửa là câu trả lời). Không kèm `correction` thì kết quả
 * phải đã được sửa sau khi đối soát mở (thiết kế M03 mục 8.9, ATTENDANCE-045).
 */
const disputeResolve = z
  .object({
    changed: z.boolean(),
    response: reason,
    correction: attendanceCorrectionSchema.optional(),
  })
  .refine((value) => value.changed || !value.correction, {
    path: ["correction"],
  });
const disputeWithdraw = z.object({ membershipId: z.string().min(1) });

async function event(
  tx: Tx,
  actorId: string | null,
  requestId: string,
  workspaceId: string,
  type: string,
  targetType: string,
  targetId: string,
  payload: Record<string, unknown>,
  why?: string,
) {
  await writeAudit(tx, {
    actorId: actorId ?? undefined,
    action: type,
    targetType,
    targetId,
    workspaceId,
    after: payload,
    reason: why,
    requestId,
  });
  await writeOutbox(tx, {
    type,
    dedupeKey: `${type}:${targetId}:${payload.version ?? 0}`,
    payload: { workspaceId, ...payload },
  });
}
function snapshot(row: {
  status: string;
  reason: string | null;
  reviewNote: string | null;
  rejectReason: string | null;
  needsReconfirm: boolean;
  lessonVersion: number;
}) {
  return {
    status: row.status,
    reason: row.reason,
    reviewNote: row.reviewNote,
    rejectReason: row.rejectReason,
    needsReconfirm: row.needsReconfirm,
    lessonVersion: row.lessonVersion,
  };
}
async function revision(
  tx: Tx,
  row: {
    id: string;
    workspaceId: string;
    version: number;
    status: string;
    reason: string | null;
    reviewNote: string | null;
    rejectReason: string | null;
    needsReconfirm: boolean;
    lessonVersion: number;
  },
  kind: Prisma.AbsenceRevisionCreateInput["kind"],
  actorId: string | null,
) {
  await tx.absenceRevision.create({
    data: {
      workspaceId: row.workspaceId,
      requestId: row.id,
      version: row.version,
      kind,
      snapshot: snapshot(row),
      actorId,
    },
  });
}

export async function submitAbsences(
  actor: M01Actor,
  raw: unknown,
  options?: IdempotencyOptions,
) {
  const input = submit.parse(raw);
  return withIdempotency(
    {
      actorId: actor.id,
      operation: "m03.absence.submit",
      key: options?.idempotencyKey,
      payload: input,
    },
    (guard) => submitAbsencesOnce(actor, input, guard),
  );
}

async function submitAbsencesOnce(
  actor: M01Actor,
  input: z.infer<typeof submit>,
  guard: IdempotencyGuard,
) {
  try {
    return await memberTransaction(actor, input.membershipId, (scope) =>
      guard(scope.tx, async () => {
        const { tx, workspaceId } = scope;
        const state = await assertMemberCanAct(scope);
        const max = await readM03Setting(
          tx,
          "attendance.absence_max_lessons_per_submit",
        );
        if (
          input.lessonIds.length > max ||
          new Set(input.lessonIds).size !== input.lessonIds.length
        )
          throw m03Error("ABSENCE_LIMIT");
        const now = await dbNow(tx);
        const horizon = new Date(now);
        horizon.setUTCDate(horizon.getUTCDate() + 399);
        const visible = await memberLessons(tx, now, horizon);
        const rows = input.lessonIds.map((id) =>
          visible.find(
            (l) => l.id === id && l.membershipId === input.membershipId,
          ),
        );
        if (
          rows.some(
            (l) =>
              !l ||
              l.classId !== state.membership.classId ||
              l.status !== "SCHEDULED" ||
              l.startsAt <= now,
          )
        )
          throw m03Error("ABSENCE_WINDOW_CLOSED");
        const existing = await tx.absenceRequest.findMany({
          where: {
            membershipId: input.membershipId,
            lessonId: { in: input.lessonIds },
            status: { in: ["PENDING", "APPROVED"] },
          },
        });
        if (existing.length)
          throw m03Error("ABSENCE_EXISTS", {
            requestIds: existing.map((r) => r.id),
          });
        const made = [];
        for (const l of rows) {
          const code = await nextAbsenceCode(tx, workspaceId);
          const row = await tx.absenceRequest.create({
            data: {
              workspaceId,
              lessonId: l!.id,
              membershipId: input.membershipId,
              code,
              status: "PENDING",
              reason: input.reason,
              source: "STUDENT",
              lessonVersion: l!.version,
              requestedById: actor.id,
              requestedAt: now,
            },
          });
          await revision(tx, row, "SUBMITTED", actor.id);
          await event(
            tx,
            actor.id,
            actor.requestId ?? "",
            workspaceId,
            M03_EVENTS.absenceSubmitted,
            "AbsenceRequest",
            row.id,
            { classId: l!.classId, lessonId: l!.id, requestId: row.id },
          );
          made.push({ id: row.id, code, version: row.version });
        }
        return made;
      }),
    );
  } catch (error) {
    throw mapM03UniqueViolation(error) ?? error;
  }
}

/**
 * Gửi/sửa/rút/xác nhận lại báo vắng chỉ khi workspace, lớp và membership đều
 * `ACTIVE` (thiết kế M03 mục 8.1 và bảng quyền): workspace bị khóa thì mọi
 * lệnh ghi của học viên bị chặn.
 */
async function assertMemberCanAct(scope: MemberScope) {
  const state = await loadMemberState(scope);
  if (
    state.workspaceStatus !== "ACTIVE" ||
    state.classStatus !== "ACTIVE" ||
    state.membership.status !== "ACTIVE"
  )
    throw m03Error("MEMBERSHIP_STATE_INVALID");
  return state;
}

export async function editMyAbsence(
  actor: M01Actor,
  requestId: string,
  raw: unknown,
) {
  const input = edit.parse(raw);
  return memberTransaction(actor, input.membershipId, async (scope) => {
    const { tx, workspaceId } = scope;
    await assertMemberCanAct(scope);
    const row = await tx.absenceRequest.findFirst({
      where: { id: requestId, membershipId: input.membershipId },
    });
    if (!row) throw m03Error("ABSENCE_WINDOW_CLOSED");
    const now = await dbNow(tx);
    const horizon = new Date(now);
    horizon.setUTCDate(horizon.getUTCDate() + 399);
    const visible = await memberLessons(tx, now, horizon);
    if (
      !visible.some(
        (l) =>
          l.id === row.lessonId && l.startsAt > now && l.status === "SCHEDULED",
      ) ||
      row.status !== "PENDING"
    )
      throw m03Error("ABSENCE_WINDOW_CLOSED");
    if (row.version !== input.expectedVersion)
      throw m03Error("ATTENDANCE_STALE");
    const updated = await tx.absenceRequest.update({
      where: { id: requestId },
      data: {
        reason: input.reason,
        needsReconfirm: false,
        version: { increment: 1 },
      },
    });
    await revision(tx, updated, "EDITED", actor.id);
    await event(
      tx,
      actor.id,
      actor.requestId ?? "",
      workspaceId,
      M03_EVENTS.absenceEdited,
      "AbsenceRequest",
      requestId,
      { requestId, lessonId: row.lessonId, version: updated.version },
    );
    return { id: requestId, version: updated.version };
  });
}

export async function reconfirmMyAbsence(
  actor: M01Actor,
  requestId: string,
  raw: unknown,
) {
  const input = withdraw.parse(raw);
  return memberTransaction(actor, input.membershipId, async (scope) => {
    const { tx, workspaceId } = scope;
    await assertMemberCanAct(scope);
    const row = await tx.absenceRequest.findFirst({
      where: { id: requestId, membershipId: input.membershipId },
    });
    if (
      !row ||
      !row.needsReconfirm ||
      !["PENDING", "APPROVED"].includes(row.status) ||
      row.version !== input.expectedVersion
    )
      throw m03Error("ABSENCE_WINDOW_CLOSED");
    const now = await dbNow(tx);
    const horizon = new Date(now);
    horizon.setUTCDate(horizon.getUTCDate() + 399);
    const visible = await memberLessons(tx, now, horizon);
    const lesson = visible.find(
      (l) =>
        l.id === row.lessonId && l.startsAt > now && l.status === "SCHEDULED",
    );
    if (!lesson) throw m03Error("ABSENCE_WINDOW_CLOSED");
    const updated = await tx.absenceRequest.update({
      where: { id: requestId },
      data: {
        needsReconfirm: false,
        lessonVersion: lesson.version,
        version: { increment: 1 },
      },
    });
    await revision(tx, updated, "EDITED", actor.id);
    await event(
      tx,
      actor.id,
      actor.requestId ?? "",
      workspaceId,
      M03_EVENTS.absenceEdited,
      "AbsenceRequest",
      requestId,
      { requestId, lessonId: row.lessonId, version: updated.version },
    );
    return { id: requestId, version: updated.version };
  });
}

export async function withdrawMyAbsence(
  actor: M01Actor,
  requestId: string,
  raw: unknown,
) {
  const input = withdraw.parse(raw);
  return memberTransaction(actor, input.membershipId, async (scope) => {
    const { tx, workspaceId } = scope;
    await assertMemberCanAct(scope);
    const row = await tx.absenceRequest.findFirst({
      where: { id: requestId, membershipId: input.membershipId },
    });
    if (!row) throw m03Error("ABSENCE_WINDOW_CLOSED");
    const now = await dbNow(tx);
    const horizon = new Date(now);
    horizon.setUTCDate(horizon.getUTCDate() + 399);
    const visible = await memberLessons(tx, now, horizon);
    if (
      !visible.some((l) => l.id === row.lessonId && l.startsAt > now) ||
      !["PENDING", "APPROVED"].includes(row.status) ||
      row.version !== input.expectedVersion ||
      (await tx.attendance.count({
        where: {
          roster: { lessonId: row.lessonId, membershipId: row.membershipId },
        },
      }))
    )
      throw m03Error("ABSENCE_WINDOW_CLOSED");
    const updated = await tx.absenceRequest.update({
      where: { id: requestId },
      data: {
        status: "WITHDRAWN",
        version: { increment: 1 },
      },
    });
    await revision(tx, updated, "WITHDRAWN", actor.id);
    await event(
      tx,
      actor.id,
      actor.requestId ?? "",
      workspaceId,
      M03_EVENTS.absenceWithdrawn,
      "AbsenceRequest",
      requestId,
      { requestId, lessonId: row.lessonId, version: updated.version },
    );
    return { id: requestId, version: updated.version };
  });
}

export async function listMyAbsences(
  actor: M01Actor & { email: string },
  membershipId: string,
) {
  return studentTransaction(actor, async (tx) => {
    const rows = await tx.absenceRequest.findMany({
      where: { membershipId, membership: { student: { userId: actor.id } } },
      orderBy: { requestedAt: "desc" },
      select: {
        id: true,
        code: true,
        lessonId: true,
        status: true,
        reason: true,
        rejectReason: true,
        reviewNote: true,
        needsReconfirm: true,
        requestedAt: true,
        version: true,
      },
    });
    return rows;
  });
}

/** Số báo vắng đã xử lý xong hiện kèm (báo vắng chờ duyệt luôn hiện đủ). */
const DECIDED_ABSENCE_LIMIT = 500;

/**
 * Báo vắng chờ duyệt lấy đủ, chỉ lịch sử đã xử lý mới giới hạn — trước đây cả
 * hai bị cắt chung ở 500 dòng mới nhất nên báo vắng chờ lâu có thể biến mất.
 */
export async function listAbsences(actor: M02Actor, classId?: string) {
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const scope = {
        workspaceId,
        ...(classId ? { lesson: { classId } } : {}),
      };
      const include = {
        lesson: {
          select: {
            id: true,
            code: true,
            startsAt: true,
            classId: true,
            classroom: { select: { name: true } },
          },
        },
        membership: {
          select: {
            student: {
              select: { code: true, user: { select: { name: true } } },
            },
          },
        },
      } as const;
      const [pending, decided] = await Promise.all([
        tx.absenceRequest.findMany({
          where: { ...scope, status: "PENDING" },
          include,
          orderBy: { requestedAt: "desc" },
        }),
        tx.absenceRequest.findMany({
          where: { ...scope, status: { not: "PENDING" } },
          include,
          orderBy: { requestedAt: "desc" },
          take: DECIDED_ABSENCE_LIMIT,
        }),
      ]);
      return [...pending, ...decided].sort(
        (a, b) => b.requestedAt.getTime() - a.requestedAt.getTime(),
      );
    },
  );
}

export async function reviewAbsence(
  actor: M02Actor,
  requestId: string,
  raw: unknown,
) {
  const input = review.parse(raw);
  return teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      const row = await tx.absenceRequest.findFirst({
        where: { id: requestId, workspaceId },
        include: { lesson: { select: { classId: true, startsAt: true } } },
      });
      if (!row) throw m03Error("ABSENCE_WINDOW_CLOSED");
      if (row.version !== input.expectedVersion)
        throw m03Error("ATTENDANCE_STALE");
      if (!["PENDING", "APPROVED", "REJECTED"].includes(row.status))
        throw m03Error("ABSENCE_WINDOW_CLOSED");
      const changing = row.status !== "PENDING";
      if (changing && !input.reason)
        throw m03Error("CORRECTION_REASON_REQUIRED");
      // Đổi quyết định chỉ được trước khi lưu điểm danh (thiết kế M03 mục
      // 8.6); sau đó phải sửa điểm danh riêng — báo "quá hạn", không phải
      // "thiếu lý do" (người dùng đã nhập lý do).
      if (
        changing &&
        (await tx.attendance.count({
          where: {
            roster: { lessonId: row.lessonId, membershipId: row.membershipId },
          },
        }))
      )
        throw m03Error("ABSENCE_WINDOW_CLOSED");
      if (input.decision === "REJECTED" && !input.rejectReason)
        throw m03Error("CORRECTION_REASON_REQUIRED");
      const now = await dbNow(tx);
      if (changing && now >= row.lesson.startsAt)
        throw m03Error("ABSENCE_WINDOW_CLOSED");
      // Ghi có điều kiện theo version: hai lần duyệt cùng lúc thì lần sau
      // nhận ATTENDANCE_STALE (409) thay vì va unique của AbsenceRevision.
      const written = await tx.absenceRequest.updateMany({
        where: { id: requestId, workspaceId, version: input.expectedVersion },
        data: {
          status: input.decision,
          reviewNote: input.reviewNote ?? null,
          rejectReason:
            input.decision === "REJECTED" ? input.rejectReason : null,
          reviewedById: actor.id,
          reviewedAt: now,
          version: { increment: 1 },
        },
      });
      if (written.count === 0) throw m03Error("ATTENDANCE_STALE");
      const updated = await tx.absenceRequest.findUniqueOrThrow({
        where: { id: requestId },
      });
      const kind = changing
        ? "DECISION_CHANGED"
        : input.decision === "APPROVED"
          ? "APPROVED"
          : "REJECTED";
      await revision(tx, updated, kind, actor.id);
      const type = changing
        ? M03_EVENTS.absenceDecisionChanged
        : input.decision === "APPROVED"
          ? M03_EVENTS.absenceApproved
          : M03_EVENTS.absenceRejected;
      await event(
        tx,
        actor.id,
        actor.requestId ?? "",
        workspaceId,
        type,
        "AbsenceRequest",
        requestId,
        {
          classId: row.lesson.classId,
          lessonId: row.lessonId,
          requestId,
          version: updated.version,
        },
        input.reason,
      );
      return {
        id: requestId,
        status: updated.status,
        version: updated.version,
      };
    },
  );
}

export async function createAbsenceOnBehalf(
  actor: M02Actor,
  lessonId: string,
  raw: unknown,
  options?: IdempotencyOptions,
) {
  const input = onBehalf.parse(raw);
  try {
    return await withIdempotency(
      {
        actorId: actor.id,
        operation: "m03.absence.on-behalf",
        key: options?.idempotencyKey,
        payload: { lessonId, input },
      },
      (guard) => createAbsenceOnBehalfOnce(actor, lessonId, input, guard),
    );
  } catch (error) {
    // Đã có báo vắng hiện hành (partial unique) → ABSENCE_EXISTS, không 500.
    throw mapM03UniqueViolation(error) ?? error;
  }
}

function createAbsenceOnBehalfOnce(
  actor: M02Actor,
  lessonId: string,
  input: z.infer<typeof onBehalf>,
  guard: IdempotencyGuard,
) {
  return teacherTransaction(actor, { write: true }, ({ tx, workspaceId }) =>
    guard(tx, async () => {
      const lesson = await tx.lesson.findFirst({
        where: { id: lessonId, workspaceId },
        select: {
          id: true,
          classId: true,
          startsAt: true,
          status: true,
          version: true,
        },
      });
      const member = await tx.membership.findFirst({
        where: {
          id: input.membershipId,
          workspaceId,
          classId: lesson?.classId,
        },
      });
      if (!lesson || !member || lesson.status !== "SCHEDULED")
        throw m03Error("ABSENCE_WINDOW_CLOSED");
      // Như học viên tự gửi (mục 11: membership `ACTIVE`): không ghi thay cho
      // người đã tạm nghỉ/thôi học/chuyển lớp.
      if (member.status !== "ACTIVE")
        throw m03Error("MEMBERSHIP_STATE_INVALID");
      const now = await dbNow(tx);
      if (now >= lesson.startsAt && !input.afterStartException)
        throw m03Error("ABSENCE_WINDOW_CLOSED");
      const code = await nextAbsenceCode(tx, workspaceId);
      const row = await tx.absenceRequest.create({
        data: {
          workspaceId,
          lessonId,
          membershipId: input.membershipId,
          code,
          status: "PENDING",
          reason: input.reason,
          source: "TEACHER_ON_BEHALF",
          lessonVersion: lesson.version,
          afterStartException: input.afterStartException ?? null,
          requestedById: actor.id,
          requestedAt: now,
        },
      });
      await revision(tx, row, "SUBMITTED", actor.id);
      await event(
        tx,
        actor.id,
        actor.requestId ?? "",
        workspaceId,
        M03_EVENTS.absenceSubmitted,
        "AbsenceRequest",
        row.id,
        { classId: lesson.classId, lessonId, requestId: row.id },
      );
      return { id: row.id, code, version: row.version };
    }),
  );
}

export async function listMyAttendance(
  actor: M01Actor & { email: string },
  membershipId: string,
) {
  return studentTransaction(actor, async (tx) => {
    const now = await dbNow(tx);
    const days = await readM03Setting(tx, "attendance.dispute_window_days");
    const rows = await tx.attendance.findMany({
      where: {
        roster: { membershipId, membership: { student: { userId: actor.id } } },
      },
      include: {
        roster: { select: { lessonId: true, eligible: true } },
        disputes: {
          select: { id: true, status: true, response: true, createdAt: true },
          orderBy: { createdAt: "desc" },
        },
      },
      orderBy: { recordedAt: "desc" },
    });
    return rows.map((r) => ({
      id: r.id,
      lessonId: r.roster.lessonId,
      status: r.status,
      lateMinutes: r.lateMinutes,
      earlyLeaveMinutes: r.earlyLeaveMinutes,
      studentNote: r.studentNote,
      recordedAt: r.recordedAt,
      voidedAt: r.voidedAt,
      eligible: r.roster.eligible,
      disputes: r.disputes,
      canDispute:
        !r.voidedAt &&
        now.getTime() - r.recordedAt.getTime() <= days * 86400000,
    }));
  });
}

export async function openMyDispute(actor: M01Actor, raw: unknown) {
  const input = disputeInput.parse(raw);
  try {
    return await memberTransaction(
      actor,
      input.membershipId,
      async ({ tx, workspaceId }) => {
        const row = await tx.attendance.findFirst({
          where: {
            id: input.attendanceId,
            roster: { membershipId: input.membershipId },
          },
        });
        if (!row || row.voidedAt) throw m03Error("DISPUTE_WINDOW_CLOSED");
        const now = await dbNow(tx);
        const days = await readM03Setting(tx, "attendance.dispute_window_days");
        if (now.getTime() - row.recordedAt.getTime() > days * 86400000)
          throw m03Error("DISPUTE_WINDOW_CLOSED");
        const dispute = await tx.attendanceDispute.create({
          data: {
            workspaceId,
            attendanceId: input.attendanceId,
            requestedById: actor.id,
            body: input.body,
            status: "OPEN",
          },
        });
        await event(
          tx,
          actor.id,
          actor.requestId ?? "",
          workspaceId,
          M03_EVENTS.disputeOpened,
          "AttendanceDispute",
          dispute.id,
          { disputeId: dispute.id, attendanceId: row.id },
        );
        return { id: dispute.id };
      },
    );
  } catch (error) {
    throw mapM03UniqueViolation(error) ?? error;
  }
}

export async function listDisputes(actor: M02Actor) {
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) =>
      tx.attendanceDispute.findMany({
        where: { workspaceId },
        include: {
          attendance: {
            include: {
              roster: {
                include: {
                  membership: {
                    include: { student: { include: { user: true } } },
                  },
                  lesson: true,
                },
              },
            },
          },
        },
        orderBy: { createdAt: "desc" },
        take: 500,
      }),
  );
}
export async function resolveDispute(
  actor: M02Actor,
  disputeId: string,
  raw: unknown,
) {
  const input = disputeResolve.parse(raw);
  return teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      // Khóa hàng đối soát: hai tab trả lời cùng lúc chỉ một bên thắng.
      await tx.$queryRaw`SELECT id FROM "AttendanceDispute" WHERE id = ${disputeId} AND "workspaceId" = ${workspaceId} FOR UPDATE`;
      const row = await tx.attendanceDispute.findFirst({
        where: { id: disputeId, workspaceId },
        include: { attendance: true },
      });
      if (!row || row.status !== "OPEN") throw m03Error("DISPUTE_NOT_OPEN");
      let correction: Awaited<ReturnType<typeof correctAttendanceRow>> | null =
        null;
      if (input.changed && input.correction)
        correction = await correctAttendanceRow({
          tx,
          workspaceId,
          actor,
          attendanceId: row.attendanceId,
          correction: input.correction,
          reason: input.response,
          disputeId,
        });
      else if (input.changed && row.attendance.recordedAt <= row.createdAt)
        // Chưa sửa kết quả sau khi đối soát mở → không được đánh dấu "đã sửa".
        throw m03Error("CORRECTION_REASON_REQUIRED");
      const now = await dbNow(tx);
      const updated = await tx.attendanceDispute.update({
        where: { id: disputeId },
        data: {
          status: input.changed ? "RESOLVED_CHANGED" : "RESOLVED_UNCHANGED",
          response: input.response,
          resolvedById: actor.id,
          resolvedAt: now,
          version: { increment: 1 },
        },
      });
      await event(
        tx,
        actor.id,
        actor.requestId ?? "",
        workspaceId,
        M03_EVENTS.disputeResolved,
        "AttendanceDispute",
        disputeId,
        { disputeId, attendanceId: row.attendanceId, version: updated.version },
      );
      return {
        id: disputeId,
        status: updated.status,
        attendanceVersion: correction?.attendanceVersion ?? null,
      };
    },
  );
}

/** Học viên rút đối soát đang mở của chính mình (ATTENDANCE-045, RLS `MEMBER`). */
export async function withdrawMyDispute(
  actor: M01Actor,
  disputeId: string,
  raw: unknown,
) {
  const input = disputeWithdraw.parse(raw);
  return memberTransaction(
    actor,
    input.membershipId,
    async ({ tx, workspaceId }) => {
      const row = await tx.attendanceDispute.findFirst({
        where: {
          id: disputeId,
          attendance: { roster: { membershipId: input.membershipId } },
        },
      });
      if (!row) throw m03Error("DISPUTE_NOT_OPEN");
      // Điều kiện status nằm trong WHERE: giáo viên vừa trả lời thì không rút được.
      const { count } = await tx.attendanceDispute.updateMany({
        where: { id: disputeId, status: "OPEN" },
        data: { status: "WITHDRAWN", version: { increment: 1 } },
      });
      if (count === 0) throw m03Error("DISPUTE_NOT_OPEN");
      await event(
        tx,
        actor.id,
        actor.requestId ?? "",
        workspaceId,
        M03_EVENTS.disputeWithdrawn,
        "AttendanceDispute",
        disputeId,
        {
          disputeId,
          attendanceId: row.attendanceId,
          version: row.version + 1,
        },
      );
      return { id: disputeId, status: "WITHDRAWN" as const };
    },
  );
}

registerLessonHook({
  key: "m03.attendance.absences",
  async onChange(ctx, change) {
    // Chỉ đổi giờ, hủy và công bố tác động tới đơn báo vắng.
    if (
      change.kind === "restored" ||
      change.kind === "completed" ||
      change.kind === "reopened"
    )
      return;
    const rows = await ctx.tx.absenceRequest.findMany({
      where: {
        workspaceId: ctx.workspaceId,
        lessonId: { in: [...change.lessonIds] },
        status: { in: ["PENDING", "APPROVED"] },
      },
    });
    for (const row of rows) {
      const lesson = await ctx.tx.lesson.findUnique({
        where: { id: row.lessonId },
        select: { version: true },
      });
      const updated = await ctx.tx.absenceRequest.update({
        where: { id: row.id },
        data:
          change.kind === "cancelled"
            ? { status: "CANCELLED", version: { increment: 1 } }
            : {
                needsReconfirm: true,
                lessonVersion: lesson!.version,
                version: { increment: 1 },
              },
      });
      await revision(
        ctx.tx,
        updated,
        change.kind === "cancelled" ? "CANCELLED" : "RESCHEDULED",
        ctx.actorId,
      );
      const type =
        change.kind === "cancelled"
          ? M03_EVENTS.absenceCancelled
          : M03_EVENTS.absenceNeedsReconfirm;
      await event(
        ctx.tx,
        ctx.actorId,
        ctx.requestId,
        ctx.workspaceId,
        type,
        "AbsenceRequest",
        row.id,
        { lessonId: row.lessonId, requestId: row.id, version: updated.version },
      );
    }
  },
});
registerCompletionEffect({
  key: "m03.attendance",
  async onComplete(ctx) {
    const rows = await ctx.tx.membershipRequest.findMany({
      where: {
        workspaceId: ctx.workspaceId,
        membership: { classId: ctx.classId },
        status: "PENDING",
      },
    });
    for (const row of rows) {
      const updated = await ctx.tx.membershipRequest.update({
        where: { id: row.id },
        data: {
          status: "CANCELLED",
          version: { increment: 1 },
        },
      });
      await event(
        ctx.tx,
        ctx.actorId,
        ctx.requestId,
        ctx.workspaceId,
        M03_EVENTS.membershipRequestCancelled,
        "MembershipRequest",
        row.id,
        { classId: ctx.classId, requestId: row.id, version: updated.version },
      );
    }
  },
});
