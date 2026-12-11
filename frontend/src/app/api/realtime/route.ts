import { m01ErrorResponse } from "@qllh/backend/m01";
import { openRealtimeResponse } from "@qllh/backend/realtime";

// Luồng SSE dài: không cache, không prerender, chạy trên Node (LISTEN/NOTIFY).
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Tín hiệu thông báo realtime của người đăng nhập (ADR 0012). */
export async function GET(request: Request) {
  try {
    return await openRealtimeResponse(request);
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
