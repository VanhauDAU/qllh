import { m01ErrorResponse } from "@qllh/backend/m01";
import { getAdminActor } from "@qllh/backend/portals/admin";
import { getAdminDashboard } from "@qllh/services";
import { jsonResponse } from "@/lib/m01-route";

export async function GET(request: Request) {
  try {
    const actor = await getAdminActor(request.headers);
    return jsonResponse({ data: await getAdminDashboard(actor) });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
