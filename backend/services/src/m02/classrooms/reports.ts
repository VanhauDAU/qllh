import { z } from "zod";
import { DomainError } from "@qllh/domain";
import {
  classOccupancy,
  dbNow,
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
  if (!row) throw new DomainError("NOT_FOUND", undefined, 404);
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
        code: row.student.code,
        name: row.alias ?? row.student.user?.name ?? "",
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
