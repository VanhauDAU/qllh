import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { voidAttendance } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";
type Context = { params: Promise<{ attendanceId: string }> };
export async function POST(request: Request, context: Context) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    const { attendanceId } = await context.params;
    return jsonResponse({
      data: await voidAttendance(actor, attendanceId, await readJson(request)),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
