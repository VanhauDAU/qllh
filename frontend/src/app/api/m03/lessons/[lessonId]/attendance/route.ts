import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { getLessonAttendance, saveLessonAttendance } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";
type Context = { params: Promise<{ lessonId: string }> };
export async function GET(request: Request, context: Context) {
  try {
    const actor = await getTeacherActor(request.headers);
    const { lessonId } = await context.params;
    return jsonResponse({ data: await getLessonAttendance(actor, lessonId) });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
export async function POST(request: Request, context: Context) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    const { lessonId } = await context.params;
    return jsonResponse({
      data: await saveLessonAttendance(
        actor,
        lessonId,
        await readJson(request),
      ),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
