import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { restoreCourse } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

export async function POST(
  request: Request,
  context: { params: Promise<{ courseId: string }> },
) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    const { courseId } = await context.params;
    return jsonResponse({
      data: await restoreCourse(actor, courseId, await readJson(request)),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
