import { m01ErrorResponse } from "@qllh/backend/m01";
import { getAdminActor } from "@qllh/backend/portals/admin";
import { searchWorkspaces } from "@qllh/services";
import { jsonResponse } from "@/lib/m01-route";

export async function GET(request: Request) {
  try {
    const actor = await getAdminActor(request.headers);
    const url = new URL(request.url);
    return jsonResponse({
      data: await searchWorkspaces(actor, {
        query: url.searchParams.get("q") ?? undefined,
        status: url.searchParams.get("status") ?? undefined,
        usage: url.searchParams.get("usage") ?? undefined,
        sort: url.searchParams.get("sort") ?? undefined,
        page: Number(url.searchParams.get("page") ?? 1),
        pageSize: Number(url.searchParams.get("pageSize") ?? 20),
      }),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
