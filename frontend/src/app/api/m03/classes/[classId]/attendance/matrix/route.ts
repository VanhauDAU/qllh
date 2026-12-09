import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { attendanceMatrix } from "@qllh/services";
import { jsonResponse } from "@/lib/m01-route";
type Context = { params: Promise<{ classId: string }> };
export async function GET(request: Request, context: Context) {
  try {
    const actor = await getTeacherActor(request.headers);
    const { classId } = await context.params;
    return jsonResponse({ data: await attendanceMatrix(actor, classId) });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
