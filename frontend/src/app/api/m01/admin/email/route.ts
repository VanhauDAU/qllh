import { m01ErrorResponse } from "@qllh/backend/m01";
import { getAdminActor } from "@qllh/backend/portals/admin";
import { resendEmailDelivery } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

/** ADMIN-023: gửi lại một email bị lỗi. */
export async function POST(request: Request) {
  try {
    const actor = await getAdminActor(request.headers, { freshMinutes: 10 });
    const body = (await readJson(request)) as Record<string, unknown>;
    return jsonResponse({
      data: await resendEmailDelivery(actor, String(body.deliveryId ?? "")),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
