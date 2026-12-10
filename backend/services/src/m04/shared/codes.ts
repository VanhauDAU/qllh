import type { Prisma } from "@qllh/database";
import { formatJournalCode } from "@qllh/domain";
import { nextCode } from "../../m02/shared";

/** Mã tài liệu TL001… tuần tự trong workspace (CodeCounter series TL). */
export function nextDocumentCode(
  tx: Prisma.TransactionClient,
  workspaceId: string,
) {
  return nextCode(tx, workspaceId, "TL");
}

/**
 * Mã nhật ký NK001… tuần tự trong lớp: `UPDATE … RETURNING` trên
 * `Classroom.nextJournalSeq` khóa hàng lớp tới hết transaction nên không trùng;
 * số đã cấp không tái dùng (rollback thì số cũng rollback).
 */
export async function nextJournalCode(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  classId: string,
) {
  const [row] = await tx.$queryRaw<Array<{ seq: number }>>`
    UPDATE "Classroom" SET "nextJournalSeq" = "nextJournalSeq" + 1
    WHERE id = ${classId} AND "workspaceId" = ${workspaceId}
    RETURNING "nextJournalSeq" - 1 AS seq`;
  if (!row) throw new Error("CLASS_NOT_FOUND");
  return formatJournalCode(row.seq);
}
