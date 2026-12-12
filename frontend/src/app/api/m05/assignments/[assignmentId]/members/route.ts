import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { listAssignableMembers } from "@qllh/services";
import { jsonResponse } from "@/lib/m01-route";

type Context = { params: Promise<{ assignmentId: string }> };

/** Học viên của lớp chưa được giao bài này. */
export async function GET(request: Request, context: Context) {
  try {
    const actor = await getTeacherActor(request.headers);
    const { assignmentId } = await context.params;
    return jsonResponse({
      data: await listAssignableMembers(actor, assignmentId),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
