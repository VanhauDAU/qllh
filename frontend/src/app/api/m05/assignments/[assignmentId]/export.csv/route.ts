import { exportBook } from "../../../../../../../../backend/services/src/m05/grading/read";
import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ assignmentId: string }> },
) {
  try {
    const actor = await getTeacherActor(request.headers);
    const { assignmentId: id } = await params;

    const data = await exportBook(actor, { assignmentId: id });
    return new Response(data, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="grading.csv"',
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
