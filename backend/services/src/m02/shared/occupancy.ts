/**
 * Đếm chỗ tại thời điểm đọc (hold hết hạn tự không tính — không chờ sweeper).
 * Chỉ gọi bên trong withCapacityLock khi kết quả dùng để quyết định ghi.
 */
import { Prisma } from "@qllh/database";
import {
  availableSeats,
  DomainError,
  occupiedSeats,
  type ClassOccupancy,
} from "@qllh/domain";
import type { CapacityLock } from "./coordinator";

export async function classOccupancy(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  classIds: readonly string[],
  now: Date,
) {
  const result = new Map<string, Omit<ClassOccupancy, "capacity">>();
  if (classIds.length === 0) return result;
  const rows = await tx.$queryRaw<
    Array<{ classId: string; active: number; paused: number; holds: number }>
  >`
    SELECT c.id AS "classId",
      (SELECT count(*)::int FROM "Membership" m
        WHERE m."workspaceId" = c."workspaceId" AND m."classId" = c.id AND m.status = 'ACTIVE') AS active,
      (SELECT count(*)::int FROM "Membership" m
        WHERE m."workspaceId" = c."workspaceId" AND m."classId" = c.id AND m.status = 'PAUSED' AND m."keepSeat") AS paused,
      (SELECT count(*)::int FROM "SeatHold" h
        WHERE h."workspaceId" = c."workspaceId" AND h."classId" = c.id AND h.status = 'HELD' AND h."expiresAt" > ${now}) AS holds
    FROM "Classroom" c
    WHERE c."workspaceId" = ${workspaceId} AND c.id IN (${Prisma.join([...classIds])})`;
  for (const row of rows)
    result.set(row.classId, {
      active: row.active,
      pausedKeepingSeat: row.paused,
      liveHolds: row.holds,
    });
  return result;
}

/** Số người phân biệt đang chiếm hạn mức học viên của workspace (C21). */
export async function workspacePersonCount(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  now: Date,
  excludePersonKey?: string,
) {
  const [row] = await tx.$queryRaw<Array<{ count: number; has: boolean }>>`
    WITH persons AS (
      SELECT COALESCE('u:' || ws."userId", 's:' || ws.id) AS k
      FROM "Membership" m
      JOIN "WorkspaceStudent" ws ON ws."workspaceId" = m."workspaceId" AND ws.id = m."studentId"
      WHERE m."workspaceId" = ${workspaceId} AND m.status IN ('ACTIVE', 'PAUSED')
      UNION
      SELECT h."personKey" FROM "SeatHold" h
      WHERE h."workspaceId" = ${workspaceId} AND h.status = 'HELD' AND h."expiresAt" > ${now}
    )
    SELECT count(*)::int AS count,
      COALESCE(bool_or(k = ${excludePersonKey ?? ""}), false) AS has
    FROM persons`;
  return { count: row?.count ?? 0, alreadyCounted: row?.has ?? false };
}

/**
 * Kiểm tra trước khi tạo một hold/membership mới cho `personKey` trong lớp.
 * Ném CLASS_FULL hoặc WORKSPACE_STUDENT_LIMIT; trả số chỗ còn lại sau khi chiếm.
 */
export async function assertSeatAvailable(
  tx: Prisma.TransactionClient,
  lock: CapacityLock,
  input: { classId: string; personKey: string; seats?: number },
) {
  const classroom = lock.classes.get(input.classId);
  if (!classroom) throw new Error("CLASS_NOT_LOCKED");
  if (classroom.status !== "ACTIVE")
    throw new DomainError("CLASS_STATE_INVALID", undefined, 409);
  const seats = input.seats ?? 1;
  const counts = (
    await classOccupancy(tx, lock.workspace.id, [input.classId], lock.now)
  ).get(input.classId) ?? { active: 0, pausedKeepingSeat: 0, liveHolds: 0 };
  const occupancy = { capacity: classroom.capacity, ...counts };
  if (availableSeats(occupancy) < seats)
    throw new DomainError("CLASS_FULL", undefined, 409, {
      capacity: classroom.capacity,
      occupied: occupiedSeats(occupancy),
    });
  const persons = await workspacePersonCount(
    tx,
    lock.workspace.id,
    lock.now,
    input.personKey,
  );
  if (
    !persons.alreadyCounted &&
    persons.count + 1 > lock.workspace.activeStudentLimit
  )
    throw new DomainError("WORKSPACE_STUDENT_LIMIT", undefined, 409, {
      limit: lock.workspace.activeStudentLimit,
    });
  return availableSeats(occupancy) - seats;
}
