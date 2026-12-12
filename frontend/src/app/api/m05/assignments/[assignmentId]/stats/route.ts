import { assignmentStats } from "../../../../../../../../backend/services/src/m05/grading/read";
import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { jsonResponse } from "@/lib/m01-route";
export async function GET(
  request: Request,
  { params }: { params: Promise<{ assignmentId: string }> },
) {
  try {
    const actor = await getTeacherActor(request.headers);
    const { assignmentId: id } = await params;

    const data = await assignmentStats(actor, id);
    return jsonResponse({ data });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
