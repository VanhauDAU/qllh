import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { requestSubmissionAgain } from "../../../../../../../../backend/services/src/m05/submissions/teacher";
import { jsonResponse, readJson } from "@/lib/m01-route";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    const { id } = await params;
    return jsonResponse({
      data: await requestSubmissionAgain(actor, id, await readJson(request)),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
