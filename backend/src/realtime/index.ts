import { DomainError } from "@qllh/domain";
import { listenChannels } from "@qllh/database/listen";
import { logger } from "@qllh/services";
import { getNotificationActor } from "../m02";
import { RealtimeHub } from "./hub";
import { createRealtimeStream, SSE_HEADERS } from "./sse";

export { RealtimeHub, REALTIME_LIMITS, type RealtimeEvent } from "./hub";
export {
  createRealtimeStream,
  SSE_HEADERS,
  SSE_TIMING,
  sseMessage,
} from "./sse";

const globalHub = globalThis as unknown as { qllhRealtimeHub?: RealtimeHub };

/** Hub dùng chung của tiến trình web (giữ qua hot reload khi dev). */
export function getRealtimeHub() {
  globalHub.qllhRealtimeHub ??= new RealtimeHub((options) =>
    listenChannels({
      ...options,
      onError: (error) =>
        logger.warn({ err: error }, "realtime listener error"),
    }),
  );
  return globalHub.qllhRealtimeHub;
}

/**
 * GET /api/realtime: luồng SSE của giáo viên/học viên đang đăng nhập (cùng
 * quyền với chuông thông báo; Admin/khách bị từ chối như API chuông).
 */
export async function openRealtimeResponse(request: Request) {
  const actor = await getNotificationActor(request.headers);
  // Chỉ giữ cookie để kiểm lại phiên; không giữ cả request trong closure dài.
  const headers = new Headers();
  const cookie = request.headers.get("cookie");
  if (cookie) headers.set("cookie", cookie);
  const stream = createRealtimeStream({
    hub: getRealtimeHub(),
    userId: actor.id,
    signal: request.signal,
    checkSession: async () => {
      try {
        const again = await getNotificationActor(headers);
        return again.id === actor.id ? "ok" : "expired";
      } catch (error) {
        if (
          error instanceof DomainError &&
          (error.status === 401 || error.status === 403)
        )
          return "expired";
        throw error;
      }
    },
  });
  if (!stream) throw new DomainError("REALTIME_BUSY", undefined, 503);
  return new Response(stream, { headers: SSE_HEADERS });
}
