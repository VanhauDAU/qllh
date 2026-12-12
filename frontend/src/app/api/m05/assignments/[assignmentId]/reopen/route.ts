import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { reopenAssignment } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

type Context = { params: Promise<{ assignmentId: string }> };

/** Mở lại nhận bài (hạn mới hoặc không hạn). */
export async function POST(request: Request, context: Context) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    const { assignmentId } = await context.params;
    return jsonResponse({
      data: await reopenAssignment(
        actor,
        assignmentId,
        await readJson(request),
      ),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
