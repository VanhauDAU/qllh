/**
 * Hàng đợi lưu trữ M04 (thiết kế 14). `backend/src/index.ts` nối vào pg-boss;
 * `pnpm infra:init` tạo hàng đợi. Phần thông báo/email M04 thuộc nhánh worker.
 */
import { M04_EVENTS } from "../shared";

export const M04_STORAGE_QUEUES = {
  /** Xác minh đối tượng sau `m04.object.uploaded`. */
  process: "m04-object-process",
  /** Dự trữ hết hạn, thử lại `FAILED`, xóa đã đánh dấu (mỗi 5 phút). */
  sweep: "m04-storage-sweep",
  /** Mồ côi, so object với DB, đối soát byte (hằng ngày). */
  daily: "m04-storage-daily",
} as const;

export type M04ObjectJob = { assetId: string; workspaceId: string };

/** Sự kiện outbox → job xác minh (null nếu không phải sự kiện tải lên). */
export function m04ObjectJob(event: {
  type: string;
  payload: unknown;
}): M04ObjectJob | null {
  if (event.type !== M04_EVENTS.objectUploaded) return null;
  return readM04ObjectJob(event.payload);
}

export function readM04ObjectJob(data: unknown): M04ObjectJob | null {
  const payload = (data ?? {}) as Record<string, unknown>;
  const assetId = typeof payload.assetId === "string" ? payload.assetId : "";
  const workspaceId =
    typeof payload.workspaceId === "string" ? payload.workspaceId : "";
  return assetId && workspaceId ? { assetId, workspaceId } : null;
}
