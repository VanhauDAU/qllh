import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { runProgramAction } from "@qllh/services";
import { idempotencyKey, jsonResponse, readJson } from "@/lib/m01-route";

type Context = { params: Promise<{ classId: string }> };
/** Thực hiện đúng thao tác vừa xem trước; cả lô hoặc không gì cả. */
export async function POST(request: Request, context: Context) {
  try {
    const { classId } = await context.params;
    return jsonResponse({
      data: await runProgramAction(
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
