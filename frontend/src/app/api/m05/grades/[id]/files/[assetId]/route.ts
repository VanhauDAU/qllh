import { detachGradeFile } from "../../../../../../../../../backend/services/src/m05/grading/grades";
import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { readJson, jsonResponse } from "@/lib/m01-route";
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string; assetId: string }> },
) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    const { id, assetId } = await params;
    const body = await readJson(request);

    const data = await detachGradeFile(actor, id, assetId, body);
    return jsonResponse({ data });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
