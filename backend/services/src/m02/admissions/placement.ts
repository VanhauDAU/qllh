/**
 * Đặt đơn đã xác minh vào PENDING / WAITLISTED / CANCELLED (thiết kế 8.3 bước 5,
 * Q02) và các thao tác danh sách chờ. Chỉ gọi bên trong withCapacityLock.
 */
import type { Prisma } from "@qllh/database";
import { availableSeats, M02_LIMITS } from "@qllh/domain";
import type { CapacityLock } from "../shared/coordinator";
import { classOccupancy } from "../shared/occupancy";
import { readM02NumberSetting } from "../shared/settings";

export async function classAvailability(
  tx: Prisma.TransactionClient,
  lock: CapacityLock,
  classId: string,
) {
  const classroom = lock.classes.get(classId)!;
  const counts = (
    await classOccupancy(tx, lock.workspace.id, [classId], lock.now)
  ).get(classId) ?? { active: 0, pausedKeepingSeat: 0, liveHolds: 0 };
  return availableSeats({ capacity: classroom.capacity, ...counts });
}

export async function waitingCount(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  classId: string,
) {
  return tx.waitlistEntry.count({
    where: { workspaceId, classId, status: "WAITING" },
  });
}

export async function waitlistHasRoom(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  classId: string,
) {
  const max = await readM02NumberSetting(tx, "admission.waitlist_max");
  return (await waitingCount(tx, workspaceId, classId)) < max;
}

/** Thêm mục cuối hàng (positionKey cách nhau 1.024). */
export async function appendWaitlist(
  tx: Prisma.TransactionClient,
  input: {
    workspaceId: string;
    classId: string;
    applicationId: string;
    now: Date;
  },
) {
  const last = await tx.waitlistEntry.findFirst({
    where: { workspaceId: input.workspaceId, classId: input.classId },
    orderBy: { positionKey: "desc" },
    select: { positionKey: true },
  });
  const positionKey =
    (last?.positionKey ?? 0n) + M02_LIMITS.waitlistPositionGap;
  const existing = await tx.waitlistEntry.findFirst({
    where: {
      workspaceId: input.workspaceId,
      applicationId: input.applicationId,
    },
  });
  if (existing)
    return tx.waitlistEntry.update({
      where: { id: existing.id },
      data: {
        status: "WAITING",
        positionKey,
        joinedAt: input.now,
        endedAt: null,
      },
    });
  return tx.waitlistEntry.create({
    data: {
      workspaceId: input.workspaceId,
      classId: input.classId,
      applicationId: input.applicationId,
      positionKey,
      joinedAt: input.now,
    },
  });
}

export async function endWaitlist(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  applicationId: string,
  status: "INVITED" | "WITHDRAWN" | "CANCELLED",
  now: Date,
) {
  await tx.waitlistEntry.updateMany({
    where: { workspaceId, applicationId, status: "WAITING" },
    data: { status, endedAt: now },
  });
}

/** Vị trí của một đơn trong hàng chờ (1 = đầu hàng), null nếu không chờ. */
export async function waitlistPosition(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  applicationId: string,
) {
  const entry = await tx.waitlistEntry.findFirst({
    where: { workspaceId, applicationId, status: "WAITING" },
  });
  if (!entry) return null;
  const ahead = await tx.waitlistEntry.count({
    where: {
      workspaceId,
      classId: entry.classId,
      status: "WAITING",
      positionKey: { lt: entry.positionKey },
    },
  });
  return ahead + 1;
}
