import { m01ErrorResponse } from "@qllh/backend/m01";
import { getStudentActor } from "@qllh/backend/m02";
import { listStudentAssignments } from "../../../../../../../backend/services/src/m05/submissions/read";
import { jsonResponse } from "@/lib/m01-route";

export async function GET(request: Request) {
  try {
    const actor = await getStudentActor(request.headers);
    return jsonResponse({
      data: await listStudentAssignments(
        actor,
        Object.fromEntries(new URL(request.url).searchParams),
      ),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
