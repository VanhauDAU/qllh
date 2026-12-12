import { resolveReview } from "../../../../../../../../backend/services/src/m05/grading/grades";
import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { readJson, jsonResponse, idempotencyKey } from "@/lib/m01-route";
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    const { id } = await params;
    const body = await readJson(request);

    const data = await resolveReview(
      actor,
      id,
      body,
      false,
      idempotencyKey(request),
    );
    return jsonResponse({ data });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
