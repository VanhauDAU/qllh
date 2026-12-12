import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { revokeAssignmentTarget } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

type Context = { params: Promise<{ assignmentId: string; targetId: string }> };

/** Thu hồi bài khỏi một học viên; bài đã nộp được giữ lại. */
export async function POST(request: Request, context: Context) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    const { assignmentId, targetId } = await context.params;
    return jsonResponse({
      data: await revokeAssignmentTarget(
        actor,
        assignmentId,
        targetId,
        await readJson(request),
      ),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
