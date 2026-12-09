import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { exportStudents } from "@qllh/services";
export async function GET(request: Request) {
  try {
    const actor = await getTeacherActor(request.headers);
    const csv = await exportStudents(actor);
    return new Response(csv, {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": "attachment; filename=students.csv",
        "cache-control": "private, no-store",
      },
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
