/**
 * Thông báo web cho sự kiện tích hợp (mục 6.5): token hết hiệu lực → báo giáo
 * viên chủ workspace MỘT lần cho mỗi phiên kết nối (dedupe theo
 * `connectionVersion` ở outbox, unique `(outboxEventId, userId, kind)`).
 * Không gửi email; payload chỉ có ID và mã lý do.
 */
import {
  payloadOf,
  str,
  system,
  workspaceOwner,
  type OutboxLike,
} from "../../m03/worker/common";
import { INTEGRATION_EVENTS } from "./service";

export async function integrationNotificationsForOutbox(event: OutboxLike) {
  if (event.type !== INTEGRATION_EVENTS.needsReconnect) return 0;
  const payload = payloadOf(event);
  const workspaceId = str(payload.workspaceId);
  if (!workspaceId) return 0;
  return system(workspaceId, `outbox:${event.id}`, async (tx) => {
    const owner = await workspaceOwner(tx, workspaceId);
    if (!owner) return 0;
    const created = await tx.notification.createMany({
      data: [
        {
          userId: owner.userId,
          workspaceId,
          category: "INTEGRATION",
          kind: "google_reconnect_required",
          targetType: "WorkspaceIntegration",
          targetId: workspaceId,
          params: { reason: str(payload.reason) },
          outboxEventId: event.id,
        },
      ],
      skipDuplicates: true,
    });
    return created.count;
  });
}
