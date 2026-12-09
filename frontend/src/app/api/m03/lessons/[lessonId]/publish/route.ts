import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { publishLesson } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

/** Công bố một buổi nháp (SCHEDULE-020). */
export async function POST(
  request: Request,
  context: { params: Promise<{ lessonId: string }> },
) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    const { lessonId } = await context.params;
    return jsonResponse({
      data: await publishLesson(actor, lessonId, await readJson(request)),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
