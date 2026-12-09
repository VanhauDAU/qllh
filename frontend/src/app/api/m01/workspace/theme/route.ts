import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { updateWorkspaceTheme } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

export async function PATCH(request: Request) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    const body = (await readJson(request)) as Record<string, unknown>;
    return jsonResponse({
      data: await updateWorkspaceTheme(actor, String(body.workspaceId ?? ""), {
        brandColor: body.brandColor ?? null,
      }),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
