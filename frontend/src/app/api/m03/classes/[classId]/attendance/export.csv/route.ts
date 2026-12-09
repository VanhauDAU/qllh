import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { attendanceCsv } from "@qllh/services";
type Context = { params: Promise<{ classId: string }> };
export async function GET(request: Request, context: Context) {
  try {
    const actor = await getTeacherActor(request.headers);
    const { classId } = await context.params;
    const csv = await attendanceCsv(actor, classId);
    return new Response(csv, {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": "attachment; filename=attendance.csv",
        "cache-control": "no-store",
      },
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
