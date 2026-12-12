import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { changeAssignmentDue } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

type Context = { params: Promise<{ assignmentId: string }> };

/** Đổi hạn chung và việc nhận bài muộn. */
export async function PATCH(request: Request, context: Context) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    const { assignmentId } = await context.params;
    return jsonResponse({
      data: await changeAssignmentDue(
        actor,
        assignmentId,
        await readJson(request),
      ),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
