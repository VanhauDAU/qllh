import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { runSyllabusAction } from "@qllh/services";
import { idempotencyKey, jsonResponse, readJson } from "@/lib/m01-route";

type Context = { params: Promise<{ classId: string }> };
/** Công bố, ẩn hoặc hiện lại tổng quan lớp. */
export async function POST(request: Request, context: Context) {
  try {
    const { classId } = await context.params;
    return jsonResponse({
      data: await runSyllabusAction(
        await getTeacherActor(request.headers, { mutation: true }),
        classId,
        await readJson(request),
        { idempotencyKey: idempotencyKey(request) },
      ),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
