import type { Prisma } from "@qllh/database";
import { formatLessonCode } from "@qllh/domain";
import { nextCode } from "../../m02/shared";

/**
 * Cấp mã buổi B001… tuần tự trong lớp (M03-D13): `UPDATE … RETURNING` trên
 * `Classroom.nextLessonSeq` khóa hàng lớp tới hết transaction nên không trùng;
 * số đã cấp không tái dùng (rollback thì số cũng rollback).
 */
export async function nextLessonCode(
  tx: Prisma.TransactionClient,
  classId: string,
) {
  const [row] = await tx.$queryRaw<Array<{ seq: number }>>`
    UPDATE "Classroom" SET "nextLessonSeq" = "nextLessonSeq" + 1
    WHERE id = ${classId}
    RETURNING "nextLessonSeq" - 1 AS seq`;
  if (!row) throw new Error("CLASS_NOT_FOUND");
  return formatLessonCode(row.seq);
}

/** Cấp nhiều mã buổi liên tiếp trong một lệnh (tạo lịch lặp). */
export async function nextLessonCodes(
  tx: Prisma.TransactionClient,
  classId: string,
  count: number,
) {
  if (count <= 0) return [];
  const [row] = await tx.$queryRaw<Array<{ first: number }>>`
    UPDATE "Classroom" SET "nextLessonSeq" = "nextLessonSeq" + ${count}
    WHERE id = ${classId}
    RETURNING "nextLessonSeq" - ${count} AS first`;
  if (!row) throw new Error("CLASS_NOT_FOUND");
  return Array.from({ length: count }, (_, index) =>
    formatLessonCode(row.first + index),
  );
}

/** Mã báo vắng BV001… tuần tự trong workspace (CodeCounter series BV). */
export function nextAbsenceCode(
  tx: Prisma.TransactionClient,
  workspaceId: string,
) {
  return nextCode(tx, workspaceId, "BV");
}
