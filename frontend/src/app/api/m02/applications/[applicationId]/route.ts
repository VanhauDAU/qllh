import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { getApplication } from "@qllh/services";
import { jsonResponse } from "@/lib/m01-route";

export async function GET(
  request: Request,
  context: RouteContext<"/api/m02/applications/[applicationId]">,
) {
  try {
    const actor = await getTeacherActor(request.headers);
    const { applicationId } = await context.params;
    return jsonResponse({ data: await getApplication(actor, applicationId) });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
