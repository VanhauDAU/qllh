/**
 * Giáo viên xét đơn (thiết kế 8.4): danh sách, chi tiết, duyệt (= phát hành
 * lời mời rồi ghi danh ngay, Q18/ADR 0009), từ chối, chuyển chờ, khôi phục, ghi chú, hàng loạt, danh sách chờ
 * và xuất CSV. Đơn UNVERIFIED không hiển thị với giáo viên.
 */
import type { Prisma } from "@qllh/database";
import {
  applicationBulkSchema,
  applicationListQuerySchema,
  applicationNoteSchema,
  applicationRejectSchema,
  DomainError,
  feeChoiceInputSchema,
  M02_LIMITS,
  toSearchText,
  waitlistReorderSchema,
  type BulkOutcome,
} from "@qllh/domain";
import { z } from "zod";
import { assertExpectedVersion } from "../../m01/shared";
import { teacherTransaction, type M02Actor } from "../shared/context";
import { withCapacityLock } from "../shared/coordinator";
import { m02Error } from "../shared/errors";
import { M02_EVENTS } from "../shared/events";
import { feeTermsView } from "../shared/fees";
import { ownedClass, record, toCsv } from "./common";
import {
  bulkOutcome,
  expireStale,
  invitationTeacherView,
  withSavepoint,
} from "./invitations";
import { admitInLock, type PreparedCredential } from "./provisioning";
import {
  appendWaitlist,
  endWaitlist,
  waitlistHasRoom,
  waitlistPosition,
} from "./placement";

const visible = { not: "UNVERIFIED" as const };

async function ownedApplication(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  id: string,
) {
  const application = await tx.application.findFirst({
    where: { id, workspaceId, status: visible },
  });
  if (!application) throw new DomainError("NOT_FOUND", undefined, 404);
  return application;
}

function listWhere(
  workspaceId: string,
  query: z.infer<typeof applicationListQuerySchema>,
) {
  const where: Prisma.ApplicationWhereInput = {
    workspaceId,
    status: query.status ?? visible,
    ...(query.classId ? { classId: query.classId } : {}),
  };
  if (query.q) {
    const text = toSearchText(query.q);
    where.OR = [
      { searchText: { contains: text } },
      { code: { contains: query.q.toUpperCase() } },
      { phoneE164: { contains: query.q.replace(/\s/g, "") } },
    ];
  }
  return where;
}

export async function listApplications(actor: M02Actor, rawQuery: unknown) {
  const query = applicationListQuerySchema.parse(rawQuery);
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const rows = await tx.application.findMany({
        where: listWhere(workspaceId, query),
        orderBy: [{ submittedAt: "desc" }, { id: "desc" }],
        take: query.limit + 1,
        ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
        include: { classroom: { select: { code: true, name: true } } },
      });
      const page = rows.slice(0, query.limit);
      const items = [];
      for (const row of page)
        items.push({
          id: row.id,
          code: row.code,
          status: row.status,
          name: row.name,
          email: row.emailNormalized,
          phoneE164: row.phoneE164,
          level: row.level,
          submittedAt: row.submittedAt,
          verifiedAt: row.verifiedAt,
          classId: row.classId,
          classCode: row.classroom.code,
          className: row.classroom.name,
          version: row.version,
          waitlistPosition:
            row.status === "WAITLISTED"
              ? await waitlistPosition(tx, workspaceId, row.id)
              : null,
        });
      const counts = await tx.application.groupBy({
        by: ["status"],
        where: {
          workspaceId,
          status: visible,
          ...(query.classId ? { classId: query.classId } : {}),
        },
        _count: { _all: true },
      });
      return {
        items,
        nextCursor: rows.length > query.limit ? page.at(-1)!.id : null,
        counts: Object.fromEntries(
          counts.map((row) => [row.status, row._count._all]),
        ),
      };
    },
  );
}

export async function getApplication(actor: M02Actor, applicationId: string) {
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const application = await tx.application.findFirst({
        where: { id: applicationId, workspaceId, status: visible },
        include: {
          classroom: {
            select: {
              code: true,
              name: true,
              status: true,
              baseFee: true,
              feeUnit: true,
              feePolicy: true,
            },
          },
          formVersion: { select: { version: true, config: true } },
          revisions: {
            orderBy: { revision: "asc" },
            select: { revision: true, kind: true, createdAt: true },
          },
          invitations: {
            orderBy: { issuedAt: "desc" },
            include: { classroom: { select: { code: true, name: true } } },
          },
        },
      });
      if (!application) throw new DomainError("NOT_FOUND", undefined, 404);
      const now = new Date();
      const { invitations, classroom, ...rest } = application;
      return {
        ...rest,
        classroom: {
          code: classroom.code,
          name: classroom.name,
          status: classroom.status,
          baseFee: classroom.baseFee.toString(),
          feePolicy: feeTermsView(classroom).feePolicy,
        },
        // Không lộ tài khoản liên kết và cột tìm kiếm nội bộ.
        userId: undefined,
        searchText: undefined,
        email: application.emailNormalized,
        waitlistPosition: await waitlistPosition(
          tx,
          workspaceId,
          application.id,
        ),
        invitations: invitations.map((invitation) =>
          invitationTeacherView(invitation, now),
        ),
      };
    },
  );
}

const approveSchema = z.object({
  message: z.string().trim().max(M02_LIMITS.invitationMessageMax).optional(),
  feeOverride: z
    .string()
    .regex(/^\d{1,15}$/)
    .nullable()
    .optional(),
  feeReason: z.string().trim().max(M02_LIMITS.reasonMax).optional(),
  feeChoice: feeChoiceInputSchema,
  waitlistBypassReason: z.string().trim().max(M02_LIMITS.reasonMax).optional(),
});

/**
 * Duyệt = phát hành lời mời rồi ghi danh ngay (Q18, ADR 0009). Ứng viên chưa
 * có tài khoản được cấp tài khoản với mật khẩu tạm khi adapter truyền
 * `credentials`; ghi danh bị chặn thì lời mời vẫn chờ như trước
 * (ADMISSION-030). Hết chỗ → CLASS_FULL.
 */
export async function approveApplication(
  actor: M02Actor,
  applicationId: string,
  rawInput: unknown,
  credentials: PreparedCredential[] = [],
) {
  const input = approveSchema.parse(rawInput ?? {});
  return teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      const application = await ownedApplication(
        tx,
        workspaceId,
        applicationId,
      );
      return withCapacityLock(
        tx,
        { workspaceId, classIds: [application.classId] },
        async (lock) => {
          await expireStale(tx, lock, actor.requestId);
          return admitInLock(
            tx,
            lock,
            {
              issue: {
                classId: application.classId,
                email: application.emailNormalized,
                name: application.name,
                applicationId,
                message: input.message,
                feeOverride: input.feeOverride,
                feeReason: input.feeReason,
                feeChoice: input.feeChoice,
                waitlistBypassReason: input.waitlistBypassReason,
              },
              name: application.name,
              phoneE164: application.phoneE164,
              locale: application.locale,
              credential: credentials[0],
              sendEmail: true,
              savepoint: "approve",
            },
            { actorId: actor.id, requestId: actor.requestId },
          );
        },
      );
    },
  );
}

async function rejectInTx(
  tx: Prisma.TransactionClient,
  actor: M02Actor,
  workspaceId: string,
  applicationId: string,
  input: { internalReason: string; publicReason?: string | null },
) {
  const now = new Date();
  const changed = await tx.application.updateMany({
    where: {
      id: applicationId,
      workspaceId,
      status: { in: ["PENDING", "WAITLISTED"] },
    },
    data: {
      status: "REJECTED",
      internalReason: input.internalReason,
      publicReason: input.publicReason ?? null,
      reviewedAt: now,
      reviewedById: actor.id,
      version: { increment: 1 },
    },
  });
  if (changed.count !== 1) throw m02Error("APPLICATION_STATE_INVALID");
  await endWaitlist(tx, workspaceId, applicationId, "CANCELLED", now);
  await record(tx, {
    event: M02_EVENTS.applicationRejected,
    actorId: actor.id,
    workspaceId,
    targetType: "Application",
    targetId: applicationId,
    requestId: actor.requestId,
    reason: input.internalReason,
    dedupeKey: `${M02_EVENTS.applicationRejected}:${applicationId}:${now.getTime()}`,
    payload: { applicationId },
  });
}

export async function rejectApplication(
  actor: M02Actor,
  applicationId: string,
  rawInput: unknown,
) {
  const input = applicationRejectSchema.parse(rawInput);
  return teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      const application = await ownedApplication(
        tx,
        workspaceId,
        applicationId,
      );
      assertExpectedVersion(application.version, input.expectedVersion);
      await rejectInTx(tx, actor, workspaceId, applicationId, input);
      return { status: "REJECTED" as const };
    },
  );
}

async function waitlistInLock(
  tx: Prisma.TransactionClient,
  actor: M02Actor,
  workspaceId: string,
  application: { id: string; classId: string; status: string },
  now: Date,
) {
  if (application.status !== "PENDING")
    throw m02Error("APPLICATION_STATE_INVALID");
  if (!(await waitlistHasRoom(tx, workspaceId, application.classId)))
    throw m02Error("WAITLIST_FULL");
  await tx.application.update({
    where: { id: application.id },
    data: {
      status: "WAITLISTED",
      reviewedAt: now,
      reviewedById: actor.id,
      version: { increment: 1 },
    },
  });
  await appendWaitlist(tx, {
    workspaceId,
    classId: application.classId,
    applicationId: application.id,
    now,
  });
  await record(tx, {
    event: M02_EVENTS.waitlistJoined,
    actorId: actor.id,
    workspaceId,
    targetType: "Application",
    targetId: application.id,
    requestId: actor.requestId,
    dedupeKey: `${M02_EVENTS.waitlistJoined}:${application.id}:${now.getTime()}`,
    payload: { applicationId: application.id },
  });
}

export async function waitlistApplication(
  actor: M02Actor,
  applicationId: string,
) {
  return teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      const found = await ownedApplication(tx, workspaceId, applicationId);
      return withCapacityLock(
        tx,
        { workspaceId, classIds: [found.classId] },
        async (lock) => {
          const application = await tx.application.findUniqueOrThrow({
            where: { id: applicationId },
          });
          await waitlistInLock(tx, actor, workspaceId, application, lock.now);
          return {
            status: "WAITLISTED" as const,
            position: await waitlistPosition(tx, workspaceId, applicationId),
          };
        },
      );
    },
  );
}

/** ADMISSION-032: khôi phục đơn bị từ chối về PENDING khi lớp còn hoạt động. */
export async function restoreApplication(
  actor: M02Actor,
  applicationId: string,
) {
  return teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      const application = await ownedApplication(
        tx,
        workspaceId,
        applicationId,
      );
      const classroom = await ownedClass(tx, workspaceId, application.classId);
      if (classroom.status !== "ACTIVE") throw m02Error("CLASS_STATE_INVALID");
      if (application.status !== "REJECTED")
        throw m02Error("APPLICATION_STATE_INVALID");
      try {
        await tx.application.update({
          where: { id: applicationId },
          data: {
            status: "PENDING",
            publicReason: null,
            version: { increment: 1 },
          },
        });
      } catch (error) {
        // Người này đã có đơn hiện hành khác cùng lớp.
        if ((error as { code?: string }).code === "P2002")
          throw m02Error("APPLICATION_STATE_INVALID");
        throw error;
      }
      await record(tx, {
        event: M02_EVENTS.applicationReopened,
        actorId: actor.id,
        workspaceId,
        targetType: "Application",
        targetId: applicationId,
        requestId: actor.requestId,
        dedupeKey: `${M02_EVENTS.applicationReopened}:${applicationId}:${application.version}`,
        payload: { applicationId },
      });
      return { status: "PENDING" as const };
    },
  );
}

export async function noteApplication(
  actor: M02Actor,
  applicationId: string,
  rawInput: unknown,
) {
  const input = applicationNoteSchema.parse(rawInput);
  return teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      const application = await ownedApplication(
        tx,
        workspaceId,
        applicationId,
      );
      assertExpectedVersion(application.version, input.expectedVersion);
      const updated = await tx.application.update({
        where: { id: applicationId },
        data: {
          privateNote: input.privateNote || null,
          version: { increment: 1 },
        },
      });
      return { version: updated.version };
    },
  );
}

/** ADMISSION-038: xử lý từng đơn theo thứ tự hàng chờ, kết quả từng dòng. */
export async function bulkApplications(
  actor: M02Actor,
  rawInput: unknown,
  credentials: PreparedCredential[] = [],
) {
  const input = applicationBulkSchema.parse(rawInput);
  if (input.action === "REJECT" && !input.internalReason)
    throw new DomainError("VALIDATION_FAILED", undefined, 400, {
      fields: ["internalReason"],
    });
  return teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      const applications = await tx.application.findMany({
        where: {
          workspaceId,
          id: { in: input.applicationIds },
          status: visible,
        },
        include: {
          waitlistEntry: { select: { positionKey: true, status: true } },
        },
      });
      const byId = new Map(applications.map((row) => [row.id, row]));
      const ordered = [...applications].sort((a, b) => {
        const ka =
          a.waitlistEntry?.status === "WAITING"
            ? a.waitlistEntry.positionKey
            : null;
        const kb =
          b.waitlistEntry?.status === "WAITING"
            ? b.waitlistEntry.positionKey
            : null;
        if (ka !== null && kb !== null) return ka < kb ? -1 : ka > kb ? 1 : 0;
        if (ka !== null) return -1;
        if (kb !== null) return 1;
        return a.submittedAt.getTime() - b.submittedAt.getTime();
      });
      const classIds = [...new Set(applications.map((row) => row.classId))];
      return withCapacityLock(tx, { workspaceId, classIds }, async (lock) => {
        await expireStale(tx, lock, actor.requestId);
        const pool = [...credentials];
        const results: Array<{
          applicationId: string;
          outcome: BulkOutcome;
          code?: string;
        }> = [];
        for (const id of input.applicationIds.filter(
          (value) => !byId.has(value),
        ))
          results.push({ applicationId: id, outcome: "NOT_FOUND" });
        for (const [index, application] of ordered.entries()) {
          try {
            const outcome = await withSavepoint(
              tx,
              `bulk_${index}`,
              async () => {
                const current = await tx.application.findUniqueOrThrow({
                  where: { id: application.id },
                });
                if (input.action === "APPROVE") {
                  const admitted = await admitInLock(
                    tx,
                    lock,
                    {
                      issue: {
                        classId: current.classId,
                        email: current.emailNormalized,
                        name: current.name,
                        applicationId: current.id,
                        // Duyệt hàng loạt đi theo thứ tự hàng chờ nên không vượt hàng.
                        waitlistBypassReason: "BULK_IN_ORDER",
                      },
                      name: current.name,
                      phoneE164: current.phoneE164,
                      locale: current.locale,
                      credential: pool[0],
                      sendEmail: true,
                      savepoint: `bulk_${index}`,
                    },
                    { actorId: actor.id, requestId: actor.requestId },
                  );
                  if (admitted.password) pool.shift();
                  return { outcome: admitted.outcome, code: admitted.code };
                }
                if (input.action === "WAITLIST") {
                  await waitlistInLock(
                    tx,
                    actor,
                    workspaceId,
                    current,
                    lock.now,
                  );
                  return { outcome: "WAITLISTED" as const };
                }
                await rejectInTx(tx, actor, workspaceId, current.id, {
                  internalReason: input.internalReason!,
                  publicReason: input.publicReason,
                });
                return { outcome: "REJECTED" as const };
              },
            );
            results.push({ applicationId: application.id, ...outcome });
          } catch (error) {
            results.push({
              applicationId: application.id,
              outcome: bulkOutcome(error),
            });
          }
        }
        return { results };
      });
    },
  );
}

// ---------------------------------------------------------------------------
// Danh sách chờ
// ---------------------------------------------------------------------------

export async function getWaitlist(actor: M02Actor, classId: string) {
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      await ownedClass(tx, workspaceId, classId);
      const entries = await tx.waitlistEntry.findMany({
        where: { workspaceId, classId, status: "WAITING" },
        orderBy: { positionKey: "asc" },
        include: {
          application: {
            select: {
              id: true,
              code: true,
              name: true,
              emailNormalized: true,
              level: true,
              version: true,
            },
          },
        },
      });
      return entries.map((entry, index) => ({
        entryId: entry.id,
        position: index + 1,
        joinedAt: entry.joinedAt,
        applicationId: entry.application.id,
        code: entry.application.code,
        name: entry.application.name,
        email: entry.application.emailNormalized,
        level: entry.application.level,
        version: entry.application.version,
      }));
    },
  );
}

/** INVITATION-036: đổi thứ tự cần lý do; positionKey cách 1.024, hết khoảng thì đánh lại. */
export async function reorderWaitlist(
  actor: M02Actor,
  classId: string,
  rawInput: unknown,
) {
  const input = waitlistReorderSchema.parse(rawInput);
  return teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      await ownedClass(tx, workspaceId, classId);
      return withCapacityLock(
        tx,
        { workspaceId, classIds: [classId] },
        async () => {
          const entries = await tx.waitlistEntry.findMany({
            where: { workspaceId, classId, status: "WAITING" },
            orderBy: { positionKey: "asc" },
          });
          const moving = entries.find((entry) => entry.id === input.entryId);
          if (!moving) throw new DomainError("NOT_FOUND", undefined, 404);
          const rest = entries.filter((entry) => entry.id !== moving.id);
          const afterIndex =
            input.afterEntryId === null
              ? -1
              : rest.findIndex((entry) => entry.id === input.afterEntryId);
          if (input.afterEntryId !== null && afterIndex < 0)
            throw new DomainError("NOT_FOUND", undefined, 404);
          const ordered = [
            ...rest.slice(0, afterIndex + 1),
            moving,
            ...rest.slice(afterIndex + 1),
          ];
          const before =
            entries.findIndex((entry) => entry.id === moving.id) + 1;
          const gap = M02_LIMITS.waitlistPositionGap;
          const prev = ordered[afterIndex]?.positionKey;
          const next = ordered[afterIndex + 2]?.positionKey;
          let key: bigint | null =
            prev === undefined
              ? next === undefined
                ? gap
                : next - gap
              : next === undefined
                ? prev + gap
                : next - prev > 1n
                  ? prev + (next - prev) / 2n
                  : null;
          if (key === null) {
            // Hết khoảng trống: đánh số lại toàn hàng theo thứ tự mới.
            for (const [index, entry] of ordered.entries())
              await tx.waitlistEntry.update({
                where: { id: entry.id },
                data: { positionKey: gap * BigInt(index + 1) },
              });
            key = gap * BigInt(afterIndex + 2);
          } else
            await tx.waitlistEntry.update({
              where: { id: moving.id },
              data: { positionKey: key },
            });
          await record(tx, {
            event: M02_EVENTS.waitlistReordered,
            actorId: actor.id,
            workspaceId,
            targetType: "WaitlistEntry",
            targetId: moving.id,
            requestId: actor.requestId,
            reason: input.reason,
            dedupeKey: `${M02_EVENTS.waitlistReordered}:${moving.id}:${Date.now()}`,
            before: { position: before },
            after: { position: afterIndex + 2 },
          });
          return { position: afterIndex + 2 };
        },
      );
    },
  );
}

/** ADMISSION-042: CSV UTF-8 BOM, chống CSV injection, có audit. */
export async function exportApplicationsCsv(
  actor: M02Actor,
  rawQuery: unknown,
) {
  const query = applicationListQuerySchema.parse({
    ...(rawQuery as object),
    limit: 100,
  });
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const rows = await tx.application.findMany({
        where: listWhere(workspaceId, query),
        orderBy: [{ submittedAt: "asc" }, { id: "asc" }],
        take: 5000,
        include: { classroom: { select: { code: true, name: true } } },
      });
      await record(tx, {
        event: M02_EVENTS.applicationsExported,
        actorId: actor.id,
        workspaceId,
        targetType: "ApplicationExport",
        targetId: query.classId ?? "all",
        requestId: actor.requestId,
        dedupeKey: `export:${actor.requestId}`,
        after: { rows: rows.length, status: query.status ?? null },
      });
      return toCsv([
        [
          "code",
          "status",
          "name",
          "email",
          "phone",
          "chineseName",
          "level",
          "goals",
          "experience",
          "availability",
          "classCode",
          "className",
          "submittedAt",
        ],
        ...rows.map((row) => [
          row.code,
          row.status,
          row.name,
          row.emailNormalized,
          row.phoneE164,
          row.chineseName,
          row.level,
          row.goals,
          row.experience,
          row.availability,
          row.classroom.code,
          row.classroom.name,
          row.submittedAt.toISOString(),
        ]),
      ]);
    },
  );
}
