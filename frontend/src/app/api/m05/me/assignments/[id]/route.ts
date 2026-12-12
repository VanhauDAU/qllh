import { m01ErrorResponse } from "@qllh/backend/m01";
import { getStudentActor } from "@qllh/backend/m02";
import { readStudentAssignment } from "../../../../../../../../backend/services/src/m05/submissions/read";
import { jsonResponse } from "@/lib/m01-route";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const actor = await getStudentActor(request.headers);
    const { id } = await params;
    return jsonResponse({ data: await readStudentAssignment(actor, id) });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
