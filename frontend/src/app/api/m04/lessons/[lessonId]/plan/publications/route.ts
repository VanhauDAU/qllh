import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { getLessonPublicationHistory } from "@qllh/services";
import { jsonResponse } from "@/lib/m01-route";

type Context = { params: Promise<{ lessonId: string }> };
/** Lịch sử công bố một buổi; `revisionId` để xem một bản. */
export async function GET(request: Request, context: Context) {
  try {
    const { lessonId } = await context.params;
    return jsonResponse({
      data: await getLessonPublicationHistory(
        await getTeacherActor(request.headers),
        lessonId,
        Object.fromEntries(new URL(request.url).searchParams),
      ),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
