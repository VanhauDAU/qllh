import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { createScheduleFromPlan } from "@qllh/services";
import { jsonResponse } from "@/lib/m01-route";

/** Q10: sinh buổi nháp từ lịch dự kiến của lớp. */
export async function POST(
  request: Request,
  context: { params: Promise<{ classId: string }> },
) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    const { classId } = await context.params;
    return jsonResponse({ data: await createScheduleFromPlan(actor, classId) });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
