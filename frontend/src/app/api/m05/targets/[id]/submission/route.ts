import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { readTargetSubmission } from "../../../../../../../../backend/services/src/m05/submissions/teacher";
import { jsonResponse } from "@/lib/m01-route";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const actor = await getTeacherActor(request.headers);
    const { id } = await params;
    return jsonResponse({ data: await readTargetSubmission(actor, id) });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
