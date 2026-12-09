import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { listApplications } from "@qllh/services";
import { jsonResponse } from "@/lib/m01-route";

export async function GET(request: Request) {
  try {
    const actor = await getTeacherActor(request.headers);
    const query = Object.fromEntries(new URL(request.url).searchParams);
    return jsonResponse({ data: await listApplications(actor, query) });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
