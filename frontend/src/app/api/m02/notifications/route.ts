import { m01ErrorResponse } from "@qllh/backend/m01";
import { getNotificationActor } from "@qllh/backend/m02";
import { listNotifications } from "@qllh/services";
import { jsonResponse } from "@/lib/m01-route";

/** Thông báo của chính người đăng nhập (giáo viên/học viên), mới nhất trước. */
export async function GET(request: Request) {
  try {
    const actor = await getNotificationActor(request.headers);
    const query = Object.fromEntries(new URL(request.url).searchParams);
    return jsonResponse({ data: await listNotifications(actor, query) });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
