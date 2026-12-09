import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { jsonResponse, readJson } from "@/lib/m01-route";
import { reviewMembershipRequest } from "@qllh/services";
type Context = { params: Promise<{ requestId: string }> };
export async function POST(request: Request, context: Context) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    const { requestId } = await context.params;
    return jsonResponse({
      data: await reviewMembershipRequest(
        actor,
        requestId,
        "APPROVE",
        await readJson(request),
      ),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
