import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { restoreLesson } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

/** Khôi phục buổi đã hủy (SCHEDULE-034). */
export async function POST(
  request: Request,
  context: { params: Promise<{ lessonId: string }> },
) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    const { lessonId } = await context.params;
    return jsonResponse({
      data: await restoreLesson(actor, lessonId, await readJson(request)),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
