import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { saveLessonNote } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

/** Ghi chú riêng của giáo viên cho buổi. */
export async function PUT(
  request: Request,
  context: { params: Promise<{ lessonId: string }> },
) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    const { lessonId } = await context.params;
    return jsonResponse({
      data: await saveLessonNote(actor, lessonId, await readJson(request)),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
