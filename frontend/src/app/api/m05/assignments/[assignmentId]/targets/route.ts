import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { addAssignmentTargets, listAssignmentTargets } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

type Context = { params: Promise<{ assignmentId: string }> };

/** Học viên được giao kèm trạng thái nộp. */
export async function GET(request: Request, context: Context) {
  try {
    const actor = await getTeacherActor(request.headers);
    const { assignmentId } = await context.params;
    return jsonResponse({
      data: await listAssignmentTargets(actor, assignmentId),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}

/** Giao thêm cho từng học viên. */
export async function POST(request: Request, context: Context) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    const { assignmentId } = await context.params;
    return jsonResponse({
      data: await addAssignmentTargets(
        actor,
        assignmentId,
        await readJson(request),
      ),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
