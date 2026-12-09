import type { MascotEvent, MascotState } from "../types";
import { statePriority } from "./registry";

export interface MascotSnapshot {
  /** State nền do màn hình/tác vụ quyết định (idle, loading, empty…). */
  base: MascotState;
  /** Phản hồi ngắn đang phát (success, error…), null nếu không có. */
  active:
    | (Readonly<Required<Pick<MascotEvent, "id" | "state" | "priority">>> &
        Pick<MascotEvent, "requestId">)
    | null;
  /** State nên truyền cho <Mascot>. */
  visual: MascotState;
}

const MAX_SEEN = 200;

/**
 * Controller theo scope (một instance hoặc một nghiệp vụ). Không dùng priority
 * toàn cục: lỗi của scope A không ngắt loader của scope B.
 * - dedupe theo event.id
 * - bỏ phản hồi lỗi thời theo requestId (chỉ request mới nhất được hiển thị)
 * - trong cùng scope, event ưu tiên thấp hơn không ghi đè event đang phát
 */
export function createMascotController(
  scope: string,
  initialBase: MascotState = "idle",
) {
  let snapshot: MascotSnapshot = {
    base: initialBase,
    active: null,
    visual: initialBase,
  };
  let latestRequest: string | undefined;
  const seen = new Set<string>();
  const listeners = new Set<() => void>();

  const commit = (base: MascotState, active: MascotSnapshot["active"]) => {
    snapshot = { base, active, visual: active?.state ?? base };
    listeners.forEach((l) => l());
  };

  return {
    scope,
    getSnapshot: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    setBase(base: MascotState) {
      if (base !== snapshot.base) commit(base, snapshot.active);
    },
    /** Đánh dấu request mới nhất; phản hồi của request cũ sẽ bị bỏ qua. */
    beginRequest(requestId: string) {
      latestRequest = requestId;
    },
    /** Hủy request: bỏ phản hồi đang phát của nó và không nhận phản hồi muộn. */
    cancelRequest(requestId: string) {
      if (latestRequest === requestId) latestRequest = undefined;
      if (snapshot.active?.requestId === requestId) commit(snapshot.base, null);
    },
    /** Trả về true nếu event được chấp nhận. */
    dispatch(event: MascotEvent): boolean {
      if (event.scope !== scope) return false;
      if (seen.has(event.id)) return false;
      seen.add(event.id);
      if (seen.size > MAX_SEEN) seen.delete(seen.values().next().value!);
      if (event.requestId !== undefined && event.requestId !== latestRequest)
        return false;
      const priority = event.priority ?? statePriority(event.state);
      if (snapshot.active && snapshot.active.priority > priority) return false;
      commit(snapshot.base, {
        id: event.id,
        state: event.state,
        priority,
        requestId: event.requestId,
      });
      return true;
    },
    /** Gọi khi one-shot kết thúc (onAnimationEnd) để trở về base state. */
    settle(id: string) {
      if (snapshot.active?.id === id) commit(snapshot.base, null);
    },
  };
}

export type MascotController = ReturnType<typeof createMascotController>;
