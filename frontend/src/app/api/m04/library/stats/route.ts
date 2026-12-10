import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { libraryStats } from "@qllh/services";
import { jsonResponse } from "@/lib/m01-route";

/** Thống kê kho. */
export async function GET(request: Request) {
  try {
    const actor = await getTeacherActor(request.headers);
    return jsonResponse({ data: await libraryStats(actor) });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
