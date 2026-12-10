import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { createLesson, listClassLessons } from "@qllh/services";
import { idempotencyKey, jsonResponse, readJson } from "@/lib/m01-route";

type Context = { params: Promise<{ classId: string }> };

/** Danh sách buổi + thống kê số buổi của lớp (mục 8.11). */
export async function GET(request: Request, context: Context) {
  try {
    const actor = await getTeacherActor(request.headers);
    const { classId } = await context.params;
    return jsonResponse({ data: await listClassLessons(actor, classId) });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}

/** Buổi lẻ / bù / bổ sung (SCHEDULE-009–012, 033, 035). */
export async function POST(request: Request, context: Context) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    const { classId } = await context.params;
    return jsonResponse({
      data: await createLesson(actor, classId, await readJson(request), {
        idempotencyKey: idempotencyKey(request),
      }),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
