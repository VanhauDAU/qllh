import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { getTeacherWorkspace, updateWorkspaceProfile } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

export async function GET(request: Request) {
  try {
    const actor = await getTeacherActor(request.headers);
    return jsonResponse({ data: await getTeacherWorkspace(actor) });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    const body = (await readJson(request)) as Record<string, unknown>;
    const workspaceId = String(body.workspaceId ?? "");
    return jsonResponse({
      data: await updateWorkspaceProfile(actor, workspaceId, body),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
