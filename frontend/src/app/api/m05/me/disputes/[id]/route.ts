import { changeMemberReview } from "../../../../../../../../backend/services/src/m05/grading/member";
import { m01ErrorResponse } from "@qllh/backend/m01";
import { getStudentActor } from "@qllh/backend/m02";
import { readJson, jsonResponse } from "@/lib/m01-route";
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const actor = await getStudentActor(request.headers, { mutation: true });
    const { id } = await params;
    const body = await readJson(request);

    const data = await changeMemberReview(actor, id, body, true);
    return jsonResponse({ data });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
