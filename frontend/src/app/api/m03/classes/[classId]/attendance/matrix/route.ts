import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { attendanceLessonColumn, attendanceMatrix } from "@qllh/services";
import { jsonResponse } from "@/lib/m01-route";
type Context = { params: Promise<{ classId: string }> };
export async function GET(request: Request, context: Context) {
  try {
    const actor = await getTeacherActor(request.headers);
    const { classId } = await context.params;
    const lessonId = new URL(request.url).searchParams.get("lessonId");
    const data =
      lessonId === null
        ? await attendanceMatrix(actor, classId)
        : await attendanceLessonColumn(actor, classId, lessonId);
    return jsonResponse({ data });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
