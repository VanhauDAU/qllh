import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { exportClassStudentsCsv } from "@qllh/services";

export async function GET(
  request: Request,
  context: { params: Promise<{ classId: string }> },
) {
  try {
    const actor = await getTeacherActor(request.headers);
    const { classId } = await context.params;
    const csv = await exportClassStudentsCsv(actor, classId);
    return new Response(csv, {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="class-${encodeURIComponent(classId)}-students.csv"`,
        "cache-control": "private, no-store",
      },
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
