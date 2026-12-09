import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { classStats } from "@qllh/services";
import { jsonResponse } from "@/lib/m01-route";
export async function GET(
  request: Request,
  context: { params: Promise<{ classId: string }> },
) {
  try {
    const actor = await getTeacherActor(request.headers);
    const { classId } = await context.params;
    return jsonResponse({ data: await classStats(actor, classId) });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
