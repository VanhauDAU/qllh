import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { listDisputes } from "@qllh/services";
import { jsonResponse } from "@/lib/m01-route";
export async function GET(request: Request) {
  try {
    const actor = await getTeacherActor(request.headers);
    return jsonResponse({ data: await listDisputes(actor) });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
