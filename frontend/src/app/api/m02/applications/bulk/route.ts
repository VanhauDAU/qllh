import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { bulkApplicationsAndEnrol } from "@qllh/backend/m02";
import { jsonResponse, readJson } from "@/lib/m01-route";

export async function POST(request: Request) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    const body = await readJson(request);
    return jsonResponse({ data: await bulkApplicationsAndEnrol(actor, body) });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
