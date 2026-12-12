import {
  BULK_RETURN_CHUNK,
  RETURN_UNCONFIRMED,
  type BulkReturnResult,
} from "@qllh/domain/client";
import type { ApiResult } from "@/lib/api-client";
import type { Queue } from "./resources";

export type BulkItem = Queue[number]["drafts"][number];
/**
 * - `waiting`: chắc chắn chưa gửi.
 * - `unconfirmed`: đã gửi nhưng mất phản hồi, có thể đã trả.
 */
export type BulkOutcome =
  | { state: "waiting" | "returned" | "unconfirmed" }
  | { state: "failed"; reason: string };
export type BulkOutcomes = ReadonlyMap<string, BulkOutcome>;

/** Lỗi không cho biết máy chủ đã ghi hay chưa. */
const lost = (code: string) =>
  code === "NETWORK_ERROR" ||
  code === "INTERNAL_ERROR" ||
  code.startsWith("HTTP_5");

export const outcomeOf = (outcomes: BulkOutcomes, id: string): BulkOutcome =>
  outcomes.get(id) ?? { state: "waiting" };

/** Các mục còn phải gửi: chưa gửi hoặc chưa rõ kết quả. */
export const pendingItems = (
  items: readonly BulkItem[],
  outcomes: BulkOutcomes,
) =>
  items.filter((item) =>
    ["waiting", "unconfirmed"].includes(outcomeOf(outcomes, item.id).state),
  );

/**
 * Gửi danh sách đã chốt theo từng lô. Chỉ gửi mục chưa có kết quả, nên gọi lại
 * với cùng khóa là thử lại đúng phần còn thiếu. Dừng ở lô đầu tiên mất phản hồi
 * hoặc bị từ chối cả lô; `stopped` là mã lỗi để báo cho giáo viên.
 */
export async function runBulkReturn({
  items,
  outcomes: before,
  send,
  onProgress,
}: {
  items: readonly BulkItem[];
  outcomes: BulkOutcomes;
  send: (items: readonly BulkItem[]) => Promise<ApiResult<BulkReturnResult[]>>;
  onProgress: (outcomes: BulkOutcomes) => void;
}): Promise<{ outcomes: BulkOutcomes; stopped: string | null }> {
  const outcomes = new Map(before);
  const queue = pendingItems(items, outcomes);
  for (let at = 0; at < queue.length; at += BULK_RETURN_CHUNK) {
    const chunk = queue.slice(at, at + BULK_RETURN_CHUNK);
    const result = await send(chunk);
    if (!result.ok) {
      if (lost(result.code))
        for (const item of chunk)
          outcomes.set(item.id, { state: "unconfirmed" });
      onProgress(new Map(outcomes));
      return { outcomes, stopped: result.code };
    }
    const rows = new Map(result.data.map((row) => [row.id, row]));
    for (const item of chunk) {
      const row = rows.get(item.id);
      outcomes.set(
        item.id,
        row?.ok
          ? { state: "returned" }
          : !row?.reason || row.reason === RETURN_UNCONFIRMED
            ? { state: "unconfirmed" }
            : { state: "failed", reason: row.reason },
      );
    }
    onProgress(new Map(outcomes));
    // Mục cuối lô không xác nhận được: máy chủ đang hỏng, chưa gửi lô tiếp.
    if (outcomeOf(outcomes, chunk.at(-1)!.id).state === "unconfirmed")
      return { outcomes, stopped: RETURN_UNCONFIRMED };
  }
  return { outcomes, stopped: null };
}
