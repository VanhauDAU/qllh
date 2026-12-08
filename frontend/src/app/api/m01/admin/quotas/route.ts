import { m01ErrorResponse } from "@qllh/backend/m01";
import { getAdminActor } from "@qllh/backend/portals/admin";
import { updateWorkspaceQuota } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

export async function PATCH(request: Request) {
  try {
    const actor = await getAdminActor(request.headers, {
      freshMinutes: 10,
    });
    return jsonResponse({
      data: await updateWorkspaceQuota(actor, await readJson(request)),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
