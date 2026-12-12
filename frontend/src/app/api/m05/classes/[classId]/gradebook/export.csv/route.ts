import { exportBook } from "../../../../../../../../../backend/services/src/m05/grading/read";
import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ classId: string }> },
) {
  try {
    const actor = await getTeacherActor(request.headers);
    const { classId } = await params;

    const query = Object.fromEntries(new URL(request.url).searchParams);
    const data = await exportBook(actor, {
      from: query.from,
      to: query.to,
      classId,
    });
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
