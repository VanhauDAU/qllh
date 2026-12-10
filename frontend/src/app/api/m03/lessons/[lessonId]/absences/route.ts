import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { createAbsenceOnBehalf } from "@qllh/services";
import { idempotencyKey, jsonResponse, readJson } from "@/lib/m01-route";
type Context = { params: Promise<{ lessonId: string }> };
export async function POST(request: Request, context: Context) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    const { lessonId } = await context.params;
    return jsonResponse({
      data: await createAbsenceOnBehalf(
        actor,
        lessonId,
        await readJson(request),
        { idempotencyKey: idempotencyKey(request) },
      ),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
