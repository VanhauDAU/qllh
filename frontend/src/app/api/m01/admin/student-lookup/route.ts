import { m01ErrorResponse } from "@qllh/backend/m01";
import { getAdminActor } from "@qllh/backend/portals/admin";
import { emergencyLookupStudent } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

export async function POST(request: Request) {
  try {
    const actor = await getAdminActor(request.headers, {
      freshMinutes: 10,
    });
    const body = (await readJson(request)) as Record<string, unknown>;
    return jsonResponse({
      data: await emergencyLookupStudent(actor, {
        email: String(body.email ?? ""),
        reason: String(body.reason ?? ""),
      }),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
