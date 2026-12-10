import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { createSchedule, plannedScheduleDefaults } from "@qllh/services";
import { idempotencyKey, jsonResponse, readJson } from "@/lib/m01-route";

type Context = { params: Promise<{ classId: string }> };

/** Gợi ý quy tắc lặp từ lịch dự kiến của lớp. */
export async function GET(request: Request, context: Context) {
  try {
    const actor = await getTeacherActor(request.headers);
    const { classId } = await context.params;
    return jsonResponse({
      data: await plannedScheduleDefaults(actor, classId),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}

/** Tạo lịch lặp theo lần xem trước (SCHEDULE-001–023). */
export async function POST(request: Request, context: Context) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    const { classId } = await context.params;
    return jsonResponse({
      data: await createSchedule(actor, classId, await readJson(request), {
        idempotencyKey: idempotencyKey(request),
      }),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
