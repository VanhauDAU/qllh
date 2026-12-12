import { readResults } from "../../../../../../../backend/services/src/m05/grading/member";
import { m01ErrorResponse } from "@qllh/backend/m01";
import { getStudentActor } from "@qllh/backend/m02";
import { jsonResponse } from "@/lib/m01-route";
export async function GET(request: Request) {
  try {
    const actor = await getStudentActor(request.headers);

    const query = Object.fromEntries(new URL(request.url).searchParams);
    const data = await readResults(actor, query);
    return jsonResponse({ data });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
