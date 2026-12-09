import { m01ErrorResponse } from "@qllh/backend/m01";
import { getStudentActor } from "@qllh/backend/m02";
import { listMyInvitations } from "@qllh/services";
import { jsonResponse } from "@/lib/m01-route";

export async function GET(request: Request) {
  try {
    const actor = await getStudentActor(request.headers);
    return jsonResponse({ data: await listMyInvitations(actor) });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
