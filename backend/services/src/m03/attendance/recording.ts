import { Prisma } from "@qllh/database";
import { attendanceNeedsReason, classAllows, M03_LIMITS } from "@qllh/domain";
import { z } from "zod";
import { writeAudit, writeOutbox } from "../../m01/shared";
import { dbNow, withCapacityLock } from "../../m02/shared/coordinator";
import { teacherTransaction, type M02Actor } from "../../m02/shared/context";
import {
  loadMembershipChanges,
  rosterEligibility,
} from "../shared/eligibility";
import { M03_EVENTS } from "../shared/events";
import { m03Error } from "../shared/errors";
import { readM03Setting } from "../shared/settings";

const status = z.enum([
  "PRESENT",
  "LATE",
  "EXCUSED_ABSENCE",
  "UNEXCUSED_ABSENCE",
]);
const entry = z.object({
  membershipId: z.string().min(1),
  status,
  lateMinutes: z.number().int().min(0).max(720).nullish(),
  earlyLeaveMinutes: z.number().int().min(0).max(720).nullish(),
  studentNote: z.string().trim().max(1000).nullish(),
  exceptionReason: z.string().trim().min(1).max(1000).nullish(),
});
const saveInput = z.object({
  expectedAttendanceVersion: z.number().int().min(0),
  /**
   * Phiên bản nháp người lưu đang thấy. Gửi kèm thì không lưu chính thức (và
   * xóa nháp) khi thiết bị khác vừa chấm thêm mà người lưu chưa thấy.
   */
  expectedDraftVersion: z.number().int().min(0).optional(),
  entries: z.array(entry).max(2000),
  reason: z.string().trim().min(1).max(1000).optional(),
  historicalAdjustment: z.boolean().optional(),
});
const draftInput = z.object({
  basedOnVersion: z.number().int().min(0),
  /** Phiên bản nháp client đang giữ; 0 = chưa có nháp. */
  expectedDraftVersion: z.number().int().min(0),
  entries: z.array(entry).max(2000),
});
const voidInput = z.object({ reason: z.string().trim().min(1).max(1000) });
/** Sửa một kết quả (dùng khi trả lời đối soát — thiết kế M03 mục 8.9). */
export const attendanceCorrectionSchema = z.object({
  status,
  lateMinutes: z.number().int().min(0).max(720).nullish(),
  earlyLeaveMinutes: z.number().int().min(0).max(720).nullish(),
  studentNote: z.string().trim().max(1000).nullish(),
});
const privateNoteInput = z.object({
  body: z.string().max(M03_LIMITS.attendancePrivateNoteMax),
  expectedVersion: z.number().int().min(0).nullable(),
});
type Tx = Prisma.TransactionClient;

async function lessonFor(tx: Tx, workspaceId: string, lessonId: string) {
  const lesson = await tx.lesson.findFirst({
    where: { id: lessonId, workspaceId },
    select: {
      id: true,
      code: true,
      classId: true,
      startsAt: true,
      endsAt: true,
      timezone: true,
      status: true,
      attendanceVersion: true,
      classroom: { select: { name: true, code: true, status: true } },
    },
  });
  if (!lesson) throw m03Error("LESSON_NOT_FOUND");
  return lesson;
}
async function rosterFor(
  tx: Tx,
  workspaceId: string,
  lesson: Awaited<ReturnType<typeof lessonFor>>,
) {
  const memberships = await tx.membership.findMany({
    where: { workspaceId, classId: lesson.classId },
    select: {
      id: true,
      studentId: true,
      student: { select: { code: true, user: { select: { name: true } } } },
    },
    orderBy: { joinedAt: "asc" },
  });
  const changes = await loadMembershipChanges(
    tx,
    memberships.map((m) => m.id),
  );
  const saved = await tx.attendanceRoster.findMany({
    where: { workspaceId, lessonId: lesson.id },
    include: { attendance: { include: { privateNote: true } } },
  });
  const byMember = new Map(saved.map((r) => [r.membershipId, r]));
  const absences = await tx.absenceRequest.findMany({
    where: {
      workspaceId,
      lessonId: lesson.id,
      status: { in: ["PENDING", "APPROVED"] },
    },
    select: {
      id: true,
      membershipId: true,
      status: true,
      needsReconfirm: true,
    },
  });
  const byAbsence = new Map(absences.map((a) => [a.membershipId, a]));
  return memberships.map((m) => {
    const prior = byMember.get(m.id);
    const eligible = rosterEligibility(
      changes.get(m.id) ?? [],
      lesson.startsAt,
    );
    const absence = byAbsence.get(m.id);
    const result = prior?.attendance;
    return {
      membershipId: m.id,
      studentId: m.studentId,
      studentCode: m.student.code,
      studentName: m.student.user?.name ?? m.student.code,
      eligible: prior?.exceptionReason ? true : eligible.eligible,
      ineligibleReason: prior?.exceptionReason
        ? null
        : eligible.ineligibleReason,
      exceptionReason: prior?.exceptionReason ?? null,
      absence: absence ?? null,
      attendance: result
        ? {
            id: result.id,
            status: result.status,
            lateMinutes: result.lateMinutes,
            earlyLeaveMinutes: result.earlyLeaveMinutes,
            studentNote: result.studentNote,
            recordedAt: result.recordedAt,
            firstRecordedAt: result.firstRecordedAt,
            voidedAt: result.voidedAt,
            version: result.version,
            // Ghi chú nội bộ: chỉ DTO giáo viên (rosterFor chỉ chạy trong teacherTransaction).
            privateNote: result.privateNote
              ? {
                  body: result.privateNote.body,
                  version: result.privateNote.version,
                }
              : null,
          }
        : null,
      suggestedStatus:
        result && !result.voidedAt
          ? result.status
          : absence?.status === "APPROVED" && !absence.needsReconfirm
            ? "EXCUSED_ABSENCE"
            : "PRESENT",
    };
  });
}

export async function getLessonAttendance(actor: M02Actor, lessonId: string) {
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const lesson = await lessonFor(tx, workspaceId, lessonId);
      const [roster, draft] = await Promise.all([
        rosterFor(tx, workspaceId, lesson),
        tx.attendanceDraft.findFirst({ where: { workspaceId, lessonId } }),
      ]);
      return {
        lesson,
        roster,
        draft: draft
          ? {
              payload: draft.payload,
              basedOnVersion: draft.basedOnVersion,
              version: draft.version,
              updatedAt: draft.updatedAt,
            }
          : null,
      };
    },
  );
}

/**
 * Nháp hiện tại khác phiên bản client đang giữ: 409 kèm nội dung nháp mới nhất
 * để client gộp theo từng học viên (không mất dấu của thiết bị nào).
 */
function assertDraftVersion(
  draft: {
    version: number;
    payload: Prisma.JsonValue;
    basedOnVersion: number;
  } | null,
  expected: number,
) {
  if ((draft?.version ?? 0) === expected) return;
  throw m03Error(
    "ATTENDANCE_DRAFT_STALE",
    {
      version: draft?.version ?? 0,
      payload: draft?.payload ?? {},
      basedOnVersion: draft?.basedOnVersion ?? null,
    },
    409,
  );
}

/**
 * Tự lưu nháp điểm danh (AUD3-01). Khóa hàng `Lesson` để các lệnh lưu nháp và
 * lưu chính thức của cùng buổi chạy lần lượt, rồi kiểm tra hai phiên bản:
 * - `basedOnVersion` phải là `attendanceVersion` hiện tại — nháp gửi muộn sau
 *   khi buổi đã lưu chính thức bị từ chối (`ATTENDANCE_STALE`);
 * - `expectedDraftVersion` (0 = chưa có nháp) phải là phiên bản nháp hiện tại —
 *   thiết bị khác vừa lưu, hoặc request tới sai thứ tự (`ATTENDANCE_DRAFT_STALE`).
 */
export async function saveAttendanceDraft(
  actor: M02Actor,
  lessonId: string,
  raw: unknown,
) {
  const input = draftInput.parse(raw);
  return teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      await tx.$queryRaw`SELECT id FROM "Lesson" WHERE id = ${lessonId} AND "workspaceId" = ${workspaceId} FOR UPDATE`;
      const lesson = await lessonFor(tx, workspaceId, lessonId);
      // Cùng quy tắc lớp với lưu buổi: lớp nháp/lưu trữ không nhận nháp.
      if (
        lesson.status === "CANCELLED" ||
        lesson.status === "DRAFT" ||
        !classAllows("attendance", lesson.classroom.status)
      )
        throw m03Error("ATTENDANCE_NOT_OPEN");
      if (lesson.attendanceVersion !== input.basedOnVersion)
        throw m03Error(
          "ATTENDANCE_STALE",
          { current: lesson.attendanceVersion },
          409,
        );
      const current = await tx.attendanceDraft.findFirst({
        where: { workspaceId, lessonId },
      });
      assertDraftVersion(current, input.expectedDraftVersion);
      const payload = Object.fromEntries(
        input.entries.map((e) => [e.membershipId, e]),
      );
      const data = {
        payload,
        basedOnVersion: input.basedOnVersion,
        updatedById: actor.id,
      };
      const draft = current
        ? await tx.attendanceDraft.update({
            where: { lessonId },
            data: { ...data, version: { increment: 1 } },
          })
        : await tx.attendanceDraft.create({
            data: { ...data, lessonId, workspaceId },
          });
      return { version: draft.version, updatedAt: draft.updatedAt };
    },
  );
}

export async function saveLessonAttendance(
  actor: M02Actor,
  lessonId: string,
  raw: unknown,
) {
  const input = saveInput.parse(raw);
  return teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      const probe = await lessonFor(tx, workspaceId, lessonId);
      return withCapacityLock(
        tx,
        { workspaceId, classIds: [probe.classId] },
        async () => {
          await tx.$queryRaw`SELECT id FROM "Lesson" WHERE id = ${lessonId} AND "workspaceId" = ${workspaceId} FOR UPDATE`;
          const lesson = await lessonFor(tx, workspaceId, lessonId);
          const now = await dbNow(tx);
          if (
            !["SCHEDULED", "COMPLETED"].includes(lesson.status) ||
            now < lesson.startsAt
          )
            throw m03Error("ATTENDANCE_NOT_OPEN");
          if (lesson.attendanceVersion !== input.expectedAttendanceVersion)
            throw m03Error(
              "ATTENDANCE_STALE",
              { current: lesson.attendanceVersion },
              409,
            );
          if (input.expectedDraftVersion !== undefined)
            assertDraftVersion(
              await tx.attendanceDraft.findFirst({
                where: { workspaceId, lessonId },
              }),
              input.expectedDraftVersion,
            );
          if (!classAllows("attendance", lesson.classroom.status))
            throw m03Error("ATTENDANCE_NOT_OPEN");
          const roster = await rosterFor(tx, workspaceId, lesson);
          const eligible = new Set(
            roster
              .filter(
                (r) =>
                  r.eligible ||
                  (r.ineligibleReason === "JOINED_AFTER_START" &&
                    input.entries.some(
                      (e) =>
                        e.membershipId === r.membershipId && e.exceptionReason,
                    )),
              )
              .map((r) => r.membershipId),
          );
          const sent = new Set(input.entries.map((e) => e.membershipId));
          if (
            sent.size !== input.entries.length ||
            sent.size !== eligible.size ||
            [...sent].some((id) => !eligible.has(id))
          )
            throw m03Error("ROSTER_MISMATCH");
          // Lưu cả roster chưa đủ điều kiện để giữ ảnh chụp tại giờ bắt đầu.
          await tx.attendanceRoster.createMany({
            data: roster.map((row) => ({
              workspaceId,
              lessonId,
              membershipId: row.membershipId,
              eligible: row.eligible,
              ineligibleReason: row.ineligibleReason,
              exceptionReason: row.exceptionReason,
              asOf: lesson.startsAt,
            })),
            skipDuplicates: true,
          });
          const editWindow = await readM03Setting(
            tx,
            "attendance.edit_window_days",
          );
          let changed = 0;
          // Người nhận thông báo (thiết kế 12.3): kết quả mới vs sửa kết quả cũ.
          const recordedIds: string[] = [];
          const correctedIds: string[] = [];
          for (const e of input.entries) {
            if (e.status !== "LATE" && e.lateMinutes != null)
              throw m03Error("ROSTER_MISMATCH");
            const current = roster.find(
              (r) => r.membershipId === e.membershipId,
            )!;
            const existing = await tx.attendanceRoster.findFirst({
              where: { workspaceId, lessonId, membershipId: e.membershipId },
              include: { attendance: true },
            });
            const rosterRow =
              existing ??
              (await tx.attendanceRoster.create({
                data: {
                  workspaceId,
                  lessonId,
                  membershipId: e.membershipId,
                  eligible: true,
                  ineligibleReason: null,
                  exceptionReason: e.exceptionReason ?? null,
                  exceptionById: e.exceptionReason ? actor.id : null,
                  asOf: lesson.startsAt,
                },
              }));
            if (e.exceptionReason && !existing?.exceptionReason) {
              await tx.attendanceRoster.update({
                where: { id: rosterRow.id },
                data: {
                  eligible: true,
                  ineligibleReason: null,
                  exceptionReason: e.exceptionReason,
                  exceptionById: actor.id,
                },
              });
              await writeAudit(tx, {
                actorId: actor.id,
                action: M03_EVENTS.rosterExceptionAdded,
                targetType: "AttendanceRoster",
                targetId: rosterRow.id,
                workspaceId,
                after: { lessonId, membershipId: e.membershipId },
                reason: e.exceptionReason,
                requestId: actor.requestId,
              });
            }
            const before = existing?.attendance;
            const next = {
              status: e.status,
              lateMinutes: e.status === "LATE" ? (e.lateMinutes ?? null) : null,
              earlyLeaveMinutes: e.earlyLeaveMinutes ?? null,
              studentNote: e.studentNote ?? null,
              absenceRequestId:
                current.absence?.id ?? before?.absenceRequestId ?? null,
            };
            if (
              before &&
              !before.voidedAt &&
              before.status === next.status &&
              before.lateMinutes === next.lateMinutes &&
              before.earlyLeaveMinutes === next.earlyLeaveMinutes &&
              before.studentNote === next.studentNote
            )
              continue;
            if (
              before &&
              (!input.reason ||
                (now.getTime() - before.firstRecordedAt.getTime() >
                  editWindow * 86400000 &&
                  !input.historicalAdjustment))
            )
              throw m03Error("CORRECTION_REASON_REQUIRED");
            if (attendanceNeedsReason(lesson.classroom.status) && !input.reason)
              throw m03Error("CORRECTION_REASON_REQUIRED");
            let attendance;
            let kind: "CREATED" | "CORRECTED" | "HISTORY_ADJUSTED" = "CREATED";
            if (!before) {
              attendance = await tx.attendance.create({
                data: {
                  workspaceId,
                  rosterId: rosterRow.id,
                  ...next,
                  recordedById: actor.id,
                  recordedAt: now,
                  firstRecordedAt: now,
                },
              });
            } else {
              if (before.voidedAt) throw m03Error("ATTENDANCE_NOT_OPEN");
              kind = input.historicalAdjustment
                ? "HISTORY_ADJUSTED"
                : "CORRECTED";
              attendance = await tx.attendance.update({
                where: { id: before.id },
                data: {
                  ...next,
                  recordedById: actor.id,
                  recordedAt: now,
                  version: { increment: 1 },
                },
              });
            }
            (kind === "CREATED" ? recordedIds : correctedIds).push(
              attendance.id,
            );
            await tx.attendanceRevision.create({
              data: {
                workspaceId,
                attendanceId: attendance.id,
                version: attendance.version,
                kind,
                before: before
                  ? {
                      status: before.status,
                      lateMinutes: before.lateMinutes,
                      earlyLeaveMinutes: before.earlyLeaveMinutes,
                      studentNote: before.studentNote,
                    }
                  : Prisma.JsonNull,
                after: {
                  status: next.status,
                  lateMinutes: next.lateMinutes,
                  earlyLeaveMinutes: next.earlyLeaveMinutes,
                  studentNote: next.studentNote,
                },
                reason: kind === "CREATED" ? null : input.reason,
                actorId: actor.id,
              },
            });
            changed++;
          }
          await tx.lesson.update({
            where: { id: lessonId },
            data: { attendanceVersion: { increment: 1 } },
          });
          await tx.attendanceDraft.deleteMany({
            where: { workspaceId, lessonId },
          });
          const event =
            lesson.attendanceVersion === 0
              ? M03_EVENTS.attendanceRecorded
              : M03_EVENTS.attendanceCorrected;
          await writeAudit(tx, {
            actorId: actor.id,
            action: event,
            targetType: "Lesson",
            targetId: lessonId,
            workspaceId,
            after: { classId: lesson.classId, count: changed },
            reason: input.reason,
            requestId: actor.requestId,
          });
          await writeOutbox(tx, {
            type: event,
            dedupeKey: `${event}:${lessonId}:${lesson.attendanceVersion + 1}`,
            // Chỉ ID: worker đọc lại kết quả lúc gửi (không PII/ghi chú).
            payload: {
              workspaceId,
              classId: lesson.classId,
              lessonId,
              recordedIds,
              correctedIds,
            },
          });
          return { attendanceVersion: lesson.attendanceVersion + 1, changed };
        },
      );
    },
  );
}

export async function voidAttendance(
  actor: M02Actor,
  attendanceId: string,
  raw: unknown,
) {
  const input = voidInput.parse(raw);
  return teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      const row = await tx.attendance.findFirst({
        where: { id: attendanceId, workspaceId },
        include: { roster: { include: { lesson: true } } },
      });
      if (!row || row.voidedAt) throw m03Error("ATTENDANCE_NOT_OPEN");
      return withCapacityLock(
        tx,
        { workspaceId, classIds: [row.roster.lesson.classId] },
        async () => {
          await tx.$queryRaw`SELECT id FROM "Lesson" WHERE id = ${row.roster.lessonId} FOR UPDATE`;
          const now = await dbNow(tx);
          const updated = await tx.attendance.update({
            where: { id: attendanceId },
            data: {
              voidedAt: now,
              voidReason: input.reason,
              version: { increment: 1 },
            },
          });
          await tx.attendanceRevision.create({
            data: {
              workspaceId,
              attendanceId,
              version: updated.version,
              kind: "VOIDED",
              before: { status: row.status },
              after: { voided: true },
              reason: input.reason,
              actorId: actor.id,
            },
          });
          await tx.lesson.update({
            where: { id: row.roster.lessonId },
            data: { attendanceVersion: { increment: 1 } },
          });
          await writeAudit(tx, {
            actorId: actor.id,
            action: M03_EVENTS.attendanceVoided,
            targetType: "Attendance",
            targetId: attendanceId,
            workspaceId,
            reason: input.reason,
            requestId: actor.requestId,
          });
          await writeOutbox(tx, {
            type: M03_EVENTS.attendanceVoided,
            dedupeKey: `${M03_EVENTS.attendanceVoided}:${attendanceId}:${updated.version}`,
            payload: {
              workspaceId,
              lessonId: row.roster.lessonId,
              attendanceId,
            },
          });
          return { id: attendanceId, version: updated.version };
        },
      );
    },
  );
}

type CorrectionContext = {
  tx: Tx;
  workspaceId: string;
  actor: M02Actor;
  attendanceId: string;
  correction: z.infer<typeof attendanceCorrectionSchema>;
  reason: string;
  /** Sửa khi trả lời đối soát: thông báo đi theo `dispute.resolved`. */
  disputeId?: string;
  /** Bảng điểm danh của lớp: chống ghi đè khi tab khác vừa lưu (409 `ATTENDANCE_STALE`). */
  expectedAttendanceVersion?: number;
  /**
   * Bảng điểm danh của lớp: kết quả quá `edit_window_days` phải được giáo viên
   * xác nhận là "sửa lịch sử" (giống `saveLessonAttendance`, Q03 M03).
   */
  requireHistoricalConfirm?: boolean;
  historicalAdjustment?: boolean;
};

/**
 * Sửa đúng một kết quả điểm danh trong transaction giáo viên đang mở (8.7):
 * khóa sức chứa lớp + hàng `Lesson`, revision `CORRECTED` (hoặc
 * `HISTORY_ADJUSTED` khi ngoài `edit_window_days` tính từ `firstRecordedAt`),
 * tăng `attendanceVersion` để tab đang mở nhận `ATTENDANCE_STALE`.
 */
export async function correctAttendanceRow({
  tx,
  workspaceId,
  actor,
  attendanceId,
  correction,
  reason,
  disputeId,
  expectedAttendanceVersion,
  requireHistoricalConfirm,
  historicalAdjustment,
}: CorrectionContext) {
  const probe = await tx.attendance.findFirst({
    where: { id: attendanceId, workspaceId },
    select: { roster: { select: { lessonId: true } } },
  });
  if (!probe) throw m03Error("ATTENDANCE_NOT_OPEN");
  const lessonId = probe.roster.lessonId;
  const head = await lessonFor(tx, workspaceId, lessonId);
  return withCapacityLock(
    tx,
    { workspaceId, classIds: [head.classId] },
    async () => {
      await tx.$queryRaw`SELECT id FROM "Lesson" WHERE id = ${lessonId} AND "workspaceId" = ${workspaceId} FOR UPDATE`;
      const lesson = await lessonFor(tx, workspaceId, lessonId);
      if (
        !["SCHEDULED", "COMPLETED"].includes(lesson.status) ||
        !classAllows("attendance", lesson.classroom.status)
      )
        throw m03Error("ATTENDANCE_NOT_OPEN");
      if (
        expectedAttendanceVersion !== undefined &&
        lesson.attendanceVersion !== expectedAttendanceVersion
      )
        throw m03Error(
          "ATTENDANCE_STALE",
          { current: lesson.attendanceVersion },
          409,
        );
      const before = await tx.attendance.findFirst({
        where: { id: attendanceId, workspaceId },
      });
      if (!before || before.voidedAt) throw m03Error("ATTENDANCE_NOT_OPEN");
      if (correction.status !== "LATE" && correction.lateMinutes != null)
        throw m03Error("ROSTER_MISMATCH");
      const next = {
        status: correction.status,
        lateMinutes:
          correction.status === "LATE"
            ? (correction.lateMinutes ?? before.lateMinutes ?? null)
            : null,
        earlyLeaveMinutes:
          correction.earlyLeaveMinutes === undefined
            ? before.earlyLeaveMinutes
            : correction.earlyLeaveMinutes,
        studentNote:
          correction.studentNote === undefined
            ? before.studentNote
            : correction.studentNote || null,
      };
      if (
        before.status === next.status &&
        before.lateMinutes === next.lateMinutes &&
        before.earlyLeaveMinutes === next.earlyLeaveMinutes &&
        before.studentNote === next.studentNote
      )
        throw m03Error("ATTENDANCE_UNCHANGED");
      const now = await dbNow(tx);
      const editWindow = await readM03Setting(
        tx,
        "attendance.edit_window_days",
      );
      const kind =
        now.getTime() - before.firstRecordedAt.getTime() > editWindow * 86400000
          ? "HISTORY_ADJUSTED"
          : "CORRECTED";
      if (
        kind === "HISTORY_ADJUSTED" &&
        requireHistoricalConfirm &&
        !historicalAdjustment
      )
        throw m03Error("CORRECTION_REASON_REQUIRED", { historical: true });
      const updated = await tx.attendance.update({
        where: { id: attendanceId },
        data: {
          ...next,
          recordedById: actor.id,
          recordedAt: now,
          version: { increment: 1 },
        },
      });
      await tx.attendanceRevision.create({
        data: {
          workspaceId,
          attendanceId,
          version: updated.version,
          kind,
          before: {
            status: before.status,
            lateMinutes: before.lateMinutes,
            earlyLeaveMinutes: before.earlyLeaveMinutes,
            studentNote: before.studentNote,
          },
          after: next,
          reason,
          actorId: actor.id,
        },
      });
      await tx.lesson.update({
        where: { id: lessonId },
        data: { attendanceVersion: { increment: 1 } },
      });
      await writeAudit(tx, {
        actorId: actor.id,
        action: M03_EVENTS.attendanceCorrected,
        targetType: "Lesson",
        targetId: lessonId,
        workspaceId,
        after: { classId: lesson.classId, attendanceId, count: 1 },
        reason,
        requestId: actor.requestId,
      });
      await writeOutbox(tx, {
        type: M03_EVENTS.attendanceCorrected,
        dedupeKey: `${M03_EVENTS.attendanceCorrected}:${lessonId}:${lesson.attendanceVersion + 1}`,
        payload: {
          workspaceId,
          classId: lesson.classId,
          lessonId,
          recordedIds: [],
          correctedIds: [attendanceId],
          ...(disputeId ? { disputeId } : {}),
        },
      });
      return {
        attendanceId,
        version: updated.version,
        attendanceVersion: lesson.attendanceVersion + 1,
        kind,
      };
    },
  );
}

const correctInput = attendanceCorrectionSchema.extend({
  reason: z.string().trim().min(1).max(1000),
  historicalAdjustment: z.boolean().optional(),
  expectedAttendanceVersion: z.number().int().min(0).optional(),
});

/**
 * Sửa một ô đã lưu trên bảng điểm danh của lớp (ADR 0013, Q03/Q11). Giữ đúng
 * quy tắc M03 8.7: bắt buộc lý do; quá hạn sửa thường thì giáo viên phải xác
 * nhận "sửa lịch sử"; tăng `attendanceVersion` và gửi `attendance_corrected`.
 */
export async function correctAttendance(
  actor: M02Actor,
  attendanceId: string,
  raw: unknown,
) {
  const input = correctInput.parse(raw);
  const { reason, historicalAdjustment, expectedAttendanceVersion, ...rest } =
    input;
  return teacherTransaction(actor, { write: true }, ({ tx, workspaceId }) =>
    correctAttendanceRow({
      tx,
      workspaceId,
      actor,
      attendanceId,
      correction: rest,
      reason,
      expectedAttendanceVersion,
      requireHistoricalConfirm: true,
      historicalAdjustment,
    }),
  );
}

/**
 * Ghi chú nội bộ của giáo viên cho một kết quả điểm danh (`AttendancePrivateNote`,
 * ≤2.000 ký tự). Không vào DTO học viên, CSV mặc định hay email. Chuỗi rỗng xóa
 * ghi chú; `expectedVersion` chống ghi đè âm thầm giữa hai tab.
 */
export async function saveAttendancePrivateNote(
  actor: M02Actor,
  attendanceId: string,
  raw: unknown,
) {
  const input = privateNoteInput.parse(raw);
  return teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      const row = await tx.attendance.findFirst({
        where: { id: attendanceId, workspaceId },
        select: { id: true },
      });
      if (!row) throw m03Error("ATTENDANCE_NOT_OPEN");
      const current = await tx.attendancePrivateNote.findFirst({
        where: { workspaceId, attendanceId },
      });
      if ((current?.version ?? null) !== input.expectedVersion)
        throw m03Error(
          "ATTENDANCE_STALE",
          { current: current?.version ?? null },
          409,
        );
      const body = input.body.trim();
      if (!body) {
        if (current)
          await tx.attendancePrivateNote.delete({ where: { attendanceId } });
        return { body: "", version: null };
      }
      const saved = current
        ? await tx.attendancePrivateNote.update({
            where: { attendanceId },
            data: { body, updatedById: actor.id, version: { increment: 1 } },
          })
        : await tx.attendancePrivateNote.create({
            data: { workspaceId, attendanceId, body, updatedById: actor.id },
          });
      return { body: saved.body, version: saved.version };
    },
  );
}
