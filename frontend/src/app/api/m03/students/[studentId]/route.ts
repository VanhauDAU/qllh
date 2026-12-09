import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { jsonResponse } from "@/lib/m01-route";
import { getStudent } from "@qllh/services";
type Context = { params: Promise<{ studentId: string }> };
export async function GET(request: Request, context: Context) {
  try {
    const actor = await getTeacherActor(request.headers);
    const { studentId } = await context.params;
    return jsonResponse({ data: await getStudent(actor, studentId) });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
