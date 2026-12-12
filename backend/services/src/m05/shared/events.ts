/** Tên sự kiện M05 — nguồn duy nhất ở `@qllh/domain` (`M05_EVENTS`). */
import type { Prisma } from "@qllh/database";
import type { M05Event } from "@qllh/domain";
import { writeAudit, writeOutbox } from "../../m01/shared";

export { M05_EVENTS, type M05Event } from "@qllh/domain";

/**
 * Audit + (nếu có `outbox`) sự kiện trong cùng transaction. Payload và before/
 * after chỉ mang ID, số đếm, trạng thái, thời điểm — không tiêu đề, điểm, nhận
 * xét hay nội dung bài làm (mục 13).
 */
export async function recordM05(
  tx: Prisma.TransactionClient,
  input: {
    event: M05Event;
    actorId: string | null;
    workspaceId: string;
    requestId: string;
    targetType: string;
    targetId: string;
    reason?: string;
    before?: Record<string, unknown>;
    after?: Record<string, unknown>;
    /** `dedupeKey` phải đổi theo mỗi lần thật sự xảy ra (kèm version/attempt). */
    outbox?: { dedupeKey: string; payload: Record<string, unknown> };
  },
) {
  await writeAudit(tx, {
    ...(input.actorId ? { actorId: input.actorId } : {}),
    action: input.event,
    targetType: input.targetType,
    targetId: input.targetId,
    workspaceId: input.workspaceId,
    ...(input.reason ? { reason: input.reason } : {}),
    ...(input.before !== undefined ? { before: input.before } : {}),
    ...(input.after !== undefined ? { after: input.after } : {}),
    requestId: input.requestId,
  });
  if (input.outbox)
    await writeOutbox(tx, {
      type: input.event,
      dedupeKey: `${input.event}:${input.outbox.dedupeKey}`,
      payload: {
        workspaceId: input.workspaceId,
        ...input.outbox.payload,
      } as Prisma.InputJsonObject,
    });
}
