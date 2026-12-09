/**
 * Tiện ích dùng chung trong phần tuyển sinh/lời mời (nhánh admissions).
 */
import type { Prisma } from "@qllh/database";
import { DomainError } from "@qllh/domain";
import { jsonObject, writeAudit, writeOutbox } from "../../m01/shared";
import type { M02Event } from "../shared/events";

export async function ownedClass(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  classId: string,
) {
  const classroom = await tx.classroom.findFirst({
    where: { id: classId, workspaceId },
  });
  if (!classroom) throw new DomainError("CLASS_NOT_FOUND", undefined, 404);
  return classroom;
}

/** Audit + outbox cùng transaction, cùng tên sự kiện (M02_EVENTS). */
export async function record(
  tx: Prisma.TransactionClient,
  input: {
    event: M02Event;
    actorId?: string;
    workspaceId: string;
    targetType: string;
    targetId: string;
    requestId: string;
    dedupeKey: string;
    before?: Record<string, unknown>;
    after?: Record<string, unknown>;
    reason?: string;
    /** Payload outbox: chỉ ID và dữ liệu không nhạy cảm, không token. */
    payload?: Record<string, unknown>;
  },
) {
  await writeAudit(tx, {
    actorId: input.actorId,
    action: input.event,
    targetType: input.targetType,
    targetId: input.targetId,
    workspaceId: input.workspaceId,
    before: input.before,
    after: input.after,
    reason: input.reason,
    requestId: input.requestId,
  });
  if (input.payload)
    await writeOutbox(tx, {
      type: input.event,
      dedupeKey: input.dedupeKey,
      payload: { workspaceId: input.workspaceId, ...input.payload },
    });
}

export { jsonObject };

/** Ô CSV an toàn: chặn CSV injection, bao ngoặc kép (thiết kế mục 13). */
export function csvCell(value: unknown) {
  let text = value === null || value === undefined ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

export function toCsv(rows: unknown[][]) {
  return `\uFEFF${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}\r\n`;
}
