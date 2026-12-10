import { z } from "zod";
import { writeAudit, writeOutbox } from "../../m01/shared";
import {
  classOccupancy,
  dbNow,
  M02_EVENTS,
  m02Error,
  teacherTransaction,
  type M02Actor,
} from "../shared";

const idSchema = z.string().min(1);

async function ensureClass(
  tx: Parameters<typeof dbNow>[0],
  workspaceId: string,
  classId: string,
) {
  const row = await tx.classroom.findFirst({
    where: { workspaceId, id: classId },
  });
  if (!row) throw m02Error("CLASS_NOT_FOUND", undefined, 404);
  return row;
}

export async function classStats(actor: M02Actor, classId: string) {
  idSchema.parse(classId);
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const row = await ensureClass(tx, workspaceId, classId);
      const now = await dbNow(tx);
      const occupancy = (
        await classOccupancy(tx, workspaceId, [classId], now)
      ).get(classId) ?? { active: 0, pausedKeepingSeat: 0, liveHolds: 0 };
      const [pendingApplications, waiting, members] = await Promise.all([
        tx.application.count({
          where: { workspaceId, classId, status: "PENDING" },
        }),
        tx.waitlistEntry.count({
          where: { workspaceId, classId, status: "WAITING" },
        }),
        tx.membership.count({ where: { workspaceId, classId } }),
      ]);
      const occupied =
        occupancy.active + occupancy.pausedKeepingSeat + occupancy.liveHolds;
      return {
        capacity: row.capacity,
        occupied,
        available: Math.max(0, row.capacity - occupied),
        active: occupancy.active,
        pausedKeepingSeat: occupancy.pausedKeepingSeat,
        liveHolds: occupancy.liveHolds,
        pendingApplications,
        waiting,
        members,
      };
    },
  );
}

export async function classStudents(actor: M02Actor, classId: string) {
  idSchema.parse(classId);
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      await ensureClass(tx, workspaceId, classId);
      const rows = await tx.membership.findMany({
        where: { workspaceId, classId },
        orderBy: [{ joinedAt: "asc" }, { id: "asc" }],
        include: {
          student: { include: { user: { include: { profile: true } } } },
        },
      });
      return rows.map((row) => ({
        id: row.id,
        /** Hồ sơ học viên trong workspace: mở trang chi tiết học viên. */
        studentId: row.studentId,
        userId: row.student.user?.id ?? null,
        code: row.student.code,
        name: row.alias ?? row.student.user?.name ?? "",
        email: row.student.user?.email ?? "",
        status: row.status,
        joinedAt: row.joinedAt,
        endedAt: row.endedAt,
      }));
    },
  );
}

/** CSV cho Excel: BOM UTF-8, CRLF và chặn ô công thức theo Q09. */
export function classStudentsCsv(
  rows: Array<{
    code: string;
    name: string;
    status: string;
    joinedAt: Date;
    endedAt: Date | null;
  }>,
) {
  const cell = (value: string) => {
    const safe = /^[=+\-@]/.test(value) ? `'${value}` : value;
    return `"${safe.replaceAll('"', '""')}"`;
  };
  const lines = [
    "code,name,status,joinedAt,endedAt",
    ...rows.map((row) =>
      [
        row.code,
        row.name,
        row.status,
        row.joinedAt.toISOString(),
        row.endedAt?.toISOString() ?? "",
      ]
        .map(cell)
        .join(","),
    ),
  ];
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

export async function exportClassStudentsCsv(actor: M02Actor, classId: string) {
  idSchema.parse(classId);
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      await ensureClass(tx, workspaceId, classId);
      const members = await tx.membership.findMany({
        where: { workspaceId, classId },
        orderBy: [{ joinedAt: "asc" }, { id: "asc" }],
        include: { student: { include: { user: true } } },
      });
      const csv = classStudentsCsv(
        members.map((row) => ({
          code: row.student.code,
          name: row.alias ?? row.student.user?.name ?? "",
          status: row.status,
          joinedAt: row.joinedAt,
          endedAt: row.endedAt,
        })),
      );
      const event = M02_EVENTS.classStudentsExported;
      await writeAudit(tx, {
        actorId: actor.id,
        action: event,
        targetType: "Classroom",
        targetId: classId,
        workspaceId,
        after: { rows: members.length },
        requestId: actor.requestId,
      });
      await writeOutbox(tx, {
        type: event,
        dedupeKey: `${event}:${classId}:${actor.requestId}`,
        payload: { workspaceId, classId, rows: members.length },
      });
      return csv;
    },
  );
}
