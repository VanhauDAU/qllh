import { m01ErrorResponse } from "@qllh/backend/m01";
import { getAdminActor } from "@qllh/backend/portals/admin";
import { listAuditEvents } from "@qllh/services";
import { jsonResponse } from "@/lib/m01-route";

export async function GET(request: Request) {
  try {
    const actor = await getAdminActor(request.headers);
    const url = new URL(request.url);
    const cursor = url.searchParams.get("cursor");
    return jsonResponse({
      data: await listAuditEvents(actor, {
        cursor: cursor ? new Date(cursor) : undefined,
        take: Number(url.searchParams.get("take") ?? 50),
      }),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
