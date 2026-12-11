import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { getLessonFeedbackBoard } from "@qllh/services";
import { jsonResponse } from "@/lib/m01-route";

type Context = { params: Promise<{ lessonId: string }> };
/** Khung Nhận xét của một buổi (ADR 0013). */
export async function GET(request: Request, context: Context) {
  try {
    return jsonResponse({
      data: await getLessonFeedbackBoard(
        await getTeacherActor(request.headers),
        (await context.params).lessonId,
      ),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
