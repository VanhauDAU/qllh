import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { getAssignmentRevision } from "@qllh/services";
import { jsonResponse } from "@/lib/m01-route";

type Context = {
  params: Promise<{ assignmentId: string; revisionId: string }>;
};

/** Nội dung một bản đề đã công bố. */
export async function GET(request: Request, context: Context) {
  try {
    const actor = await getTeacherActor(request.headers);
    const { assignmentId, revisionId } = await context.params;
    return jsonResponse({
      data: await getAssignmentRevision(actor, assignmentId, revisionId),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
