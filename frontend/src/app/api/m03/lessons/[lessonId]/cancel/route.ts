import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { cancelLesson, previewLessonCancellation } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

export async function GET(
  request: Request,
  context: { params: Promise<{ lessonId: string }> },
) {
  try {
    const actor = await getTeacherActor(request.headers);
    const { lessonId } = await context.params;
    return jsonResponse({
      data: await previewLessonCancellation(actor, lessonId),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}

/** Hủy buổi có lý do (SCHEDULE-032). */
export async function POST(
  request: Request,
  context: { params: Promise<{ lessonId: string }> },
) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    const { lessonId } = await context.params;
    return jsonResponse({
      data: await cancelLesson(actor, lessonId, await readJson(request)),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
