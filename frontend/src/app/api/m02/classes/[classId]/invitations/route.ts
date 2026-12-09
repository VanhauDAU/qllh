import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { issueClassInvitations } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

export async function POST(
  request: Request,
  context: RouteContext<"/api/m02/classes/[classId]/invitations">,
) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    const { classId } = await context.params;
    const body = await readJson(request);
    return jsonResponse(
      { data: await issueClassInvitations(actor, classId, body) },
      { status: 201 },
    );
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
