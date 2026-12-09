import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { bulkApplications } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

export async function POST(request: Request) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    const body = await readJson(request);
    return jsonResponse({ data: await bulkApplications(actor, body) });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
