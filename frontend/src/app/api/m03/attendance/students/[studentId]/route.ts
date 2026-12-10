import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { studentAttendanceForTeacher } from "@qllh/services";
import { jsonResponse } from "@/lib/m01-route";
type Context = { params: Promise<{ studentId: string }> };
export async function GET(request: Request, context: Context) {
  try {
    const actor = await getTeacherActor(request.headers);
    const { studentId } = await context.params;
    return jsonResponse({
      data: await studentAttendanceForTeacher(actor, studentId),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
