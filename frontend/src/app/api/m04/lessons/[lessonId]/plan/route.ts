import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { getLessonPlan, saveLessonPlan } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

type Context = { params: Promise<{ lessonId: string }> };
/** Giáo án của một buổi (ADR 0013, Q06). */
export async function GET(request: Request, context: Context) {
  try {
    return jsonResponse({
      data: await getLessonPlan(
        await getTeacherActor(request.headers),
        (await context.params).lessonId,
      ),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}

/** Tự lưu giáo án (`expectedVersion`, 0 khi chưa có). */
export async function PUT(request: Request, context: Context) {
  try {
    return jsonResponse({
      data: await saveLessonPlan(
        await getTeacherActor(request.headers, { mutation: true }),
        (await context.params).lessonId,
        await readJson(request),
      ),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
