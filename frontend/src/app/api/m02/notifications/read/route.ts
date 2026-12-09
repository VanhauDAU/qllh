import { m01ErrorResponse } from "@qllh/backend/m01";
import { getNotificationActor } from "@qllh/backend/m02";
import { readNotifications } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

/**
 * `{ id }` mở một thông báo (đánh dấu đã đọc + kiểm tra lại quyền, trả `href`);
 * `{ ids }` hoặc `{ all: true }` chỉ đánh dấu đã đọc.
 */
export async function POST(request: Request) {
  try {
    const actor = await getNotificationActor(request.headers, {
      mutation: true,
    });
    const body = await readJson(request);
    return jsonResponse({ data: await readNotifications(actor, body) });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
