import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { reopenLesson } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

/** Mở lại buổi đã hoàn thành để sửa sai (SCHEDULE-037). */
export async function POST(
  request: Request,
  context: { params: Promise<{ lessonId: string }> },
) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    const { lessonId } = await context.params;
    return jsonResponse({
      data: await reopenLesson(actor, lessonId, await readJson(request)),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
