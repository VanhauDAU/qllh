import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import {
  cancelWorkspaceClosure,
  requestWorkspaceClosure,
} from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

export async function POST(request: Request) {
  try {
    const actor = await getTeacherActor(request.headers, {
      mutation: true,
      freshMinutes: 10,
    });
    const body = (await readJson(request)) as Record<string, unknown>;
    return jsonResponse({
      data: await requestWorkspaceClosure(
        actor,
        String(body.workspaceId ?? ""),
        String(body.reason ?? ""),
      ),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}

export async function DELETE(request: Request) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    const body = (await readJson(request)) as Record<string, unknown>;
    return jsonResponse({
      data: await cancelWorkspaceClosure(actor, String(body.workspaceId ?? "")),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
