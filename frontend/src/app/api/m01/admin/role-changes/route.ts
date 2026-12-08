import { m01ErrorResponse } from "@qllh/backend/m01";
import { getAdminActor } from "@qllh/backend/portals/admin";
import { requestRoleChange } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

export async function POST(request: Request) {
  try {
    const actor = await getAdminActor(request.headers, {
      freshMinutes: 10,
    });
    return jsonResponse(
      { data: await requestRoleChange(actor, await readJson(request)) },
      { status: 201 },
    );
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
