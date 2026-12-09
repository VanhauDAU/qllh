import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { jsonResponse, readJson } from "@/lib/m01-route";
import { putStudentNote } from "@qllh/services";
type Context = { params: Promise<{ studentId: string; classId: string }> };
export async function PUT(request: Request, context: Context) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    const { studentId, classId } = await context.params;
    return jsonResponse({
      data: await putStudentNote(
        actor,
        studentId,
        classId,
        await readJson(request),
      ),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
