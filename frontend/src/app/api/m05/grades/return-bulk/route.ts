import { returnGrades } from "../../../../../../../backend/services/src/m05/grading/grades";
import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { readJson, jsonResponse, idempotencyKey } from "@/lib/m01-route";
export async function POST(request: Request) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });

    const body = await readJson(request);

    const data = await returnGrades(actor, body, idempotencyKey(request));
    return jsonResponse({ data });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
