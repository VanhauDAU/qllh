import { gradebook } from "../../../../../../../backend/services/src/m05/grading/read";
import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { jsonResponse } from "@/lib/m01-route";
export async function GET(request: Request) {
  try {
    const actor = await getTeacherActor(request.headers);

    const query = Object.fromEntries(new URL(request.url).searchParams);
    const data = await gradebook(actor, query);
    return jsonResponse({ data });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
