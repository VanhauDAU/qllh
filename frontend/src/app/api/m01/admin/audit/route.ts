import { m01ErrorResponse } from "@qllh/backend/m01";
import { getAdminActor } from "@qllh/backend/portals/admin";
import { listAuditEvents } from "@qllh/services";
import { jsonResponse } from "@/lib/m01-route";

export async function GET(request: Request) {
  try {
    const actor = await getAdminActor(request.headers);
    const url = new URL(request.url);
    return jsonResponse({
      data: await listAuditEvents(actor, {
        action: url.searchParams.get("action") ?? undefined,
        targetType: url.searchParams.get("targetType") ?? undefined,
        from: url.searchParams.get("from") ?? undefined,
        to: url.searchParams.get("to") ?? undefined,
        page: Number(url.searchParams.get("page") ?? 1),
        pageSize: Number(url.searchParams.get("pageSize") ?? 20),
      }),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
