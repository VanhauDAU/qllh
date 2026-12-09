import type { Prisma } from "@qllh/database";
import {
  admissionHistoryActions,
  admissionHistoryQuerySchema,
  DomainError,
} from "@qllh/domain";
import { teacherTransaction, type M02Actor } from "../shared/context";

const actions: readonly string[] = admissionHistoryActions;

function decodeCursor(value: string) {
  try {
    const data = JSON.parse(
      Buffer.from(value, "base64url").toString("utf8"),
    ) as { createdAt?: string; id?: string };
    if (
      typeof data.id !== "string" ||
      typeof data.createdAt !== "string" ||
      Number.isNaN(Date.parse(data.createdAt))
    )
      throw new Error("invalid cursor");
    return { createdAt: new Date(data.createdAt), id: data.id };
  } catch {
    throw new DomainError("INVALID_CURSOR", undefined, 400);
  }
}

function encodeCursor(row: { createdAt: Date; id: string }) {
  return Buffer.from(
    JSON.stringify({ createdAt: row.createdAt.toISOString(), id: row.id }),
  ).toString("base64url");
}

export async function listAdmissionHistory(actor: M02Actor, rawQuery: unknown) {
  const query = admissionHistoryQuerySchema.parse(rawQuery);
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      // AuditEvent không có RLS: workspaceId ở đây chỉ lấy từ actor phía server.
      const where: Prisma.AuditEventWhereInput = {
        workspaceId,
        action: query.action ?? { in: [...actions] },
        createdAt: {
          ...(query.from
            ? { gte: new Date(`${query.from}T00:00:00.000Z`) }
            : {}),
          ...(query.to
            ? {
                lt: new Date(
                  Date.parse(`${query.to}T00:00:00.000Z`) + 86_400_000,
                ),
              }
            : {}),
        },
      };
      if (query.classId) {
        const [applications, invitations, entries] = await Promise.all([
          tx.application.findMany({
            where: { workspaceId, classId: query.classId },
            select: { id: true },
          }),
          tx.invitation.findMany({
            where: { workspaceId, classId: query.classId },
            select: { id: true },
          }),
          tx.waitlistEntry.findMany({
            where: { workspaceId, classId: query.classId },
            select: { id: true },
          }),
        ]);
        where.OR = [
          {
            targetType: "Application",
            targetId: { in: applications.map((row) => row.id) },
          },
          {
            targetType: "Invitation",
            targetId: { in: invitations.map((row) => row.id) },
          },
          {
            targetType: "WaitlistEntry",
            targetId: { in: entries.map((row) => row.id) },
          },
        ];
      }
      if (query.cursor) {
        const position = decodeCursor(query.cursor);
        const cursor = await tx.auditEvent.findFirst({
          where: { ...where, id: position.id, createdAt: position.createdAt },
          select: { id: true },
        });
        if (!cursor) throw new DomainError("INVALID_CURSOR", undefined, 400);
        where.AND = [
          {
            OR: [
              { createdAt: { lt: position.createdAt } },
              { createdAt: position.createdAt, id: { lt: position.id } },
            ],
          },
        ];
      }
      const rows = await tx.auditEvent.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: query.limit + 1,
        select: {
          id: true,
          createdAt: true,
          action: true,
          actorId: true,
          targetType: true,
          targetId: true,
          reason: true,
        },
      });
      const targetIds = rows.flatMap((row) =>
        row.targetId ? [row.targetId] : [],
      );
      const [applications, invitations, waitlist, users] = await Promise.all([
        tx.application.findMany({
          where: { workspaceId, id: { in: targetIds } },
          select: {
            id: true,
            code: true,
            classId: true,
            classroom: { select: { name: true } },
          },
        }),
        tx.invitation.findMany({
          where: { workspaceId, id: { in: targetIds } },
          select: {
            id: true,
            code: true,
            classId: true,
            classroom: { select: { name: true } },
          },
        }),
        tx.waitlistEntry.findMany({
          where: { workspaceId, id: { in: targetIds } },
          select: {
            id: true,
            classId: true,
            classroom: { select: { name: true } },
            application: { select: { code: true } },
          },
        }),
        tx.user.findMany({
          where: {
            id: {
              in: rows.flatMap((row) => (row.actorId ? [row.actorId] : [])),
            },
          },
          select: { id: true, name: true },
        }),
      ]);
      const appMap = new Map(applications.map((row) => [row.id, row]));
      const invitationMap = new Map(invitations.map((row) => [row.id, row]));
      const waitlistMap = new Map(waitlist.map((row) => [row.id, row]));
      const userMap = new Map(users.map((row) => [row.id, row.name]));
      const resolved = rows.map((row) => {
        const target =
          row.targetType === "Application"
            ? appMap.get(row.targetId ?? "")
            : row.targetType === "Invitation"
              ? invitationMap.get(row.targetId ?? "")
              : waitlistMap.get(row.targetId ?? "");
        return {
          id: row.id,
          createdAt: row.createdAt,
          action: row.action,
          actorName: row.actorId ? (userMap.get(row.actorId) ?? null) : null,
          code: target
            ? "code" in target
              ? target.code
              : target.application.code
            : null,
          className: target?.classroom.name ?? null,
          reason: [
            "m02.application.rejected",
            "m02.invitation.revoked",
            "m02.invitation.reissued",
            "m02.waitlist.reordered",
          ].includes(row.action)
            ? row.reason
            : null,
        };
      });
      const page = resolved.slice(0, query.limit);
      return {
        items: page,
        nextCursor:
          rows.length > query.limit
            ? encodeCursor(rows[query.limit - 1]!)
            : null,
      };
    },
  );
}
