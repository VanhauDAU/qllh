import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { listLessons } from "@qllh/services";
import { jsonResponse } from "@/lib/m01-route";

/** Lịch dạy: buổi của workspace trong khoảng `from`–`to` (SCHEDULE-053). */
export async function GET(request: Request) {
  try {
    const actor = await getTeacherActor(request.headers);
    const params = new URL(request.url).searchParams;
    return jsonResponse({
      data: await listLessons(actor, {
        from: params.get("from") ?? undefined,
        to: params.get("to") ?? undefined,
        classId: params.get("classId") || undefined,
        status: params.get("status") || undefined,
      }),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
