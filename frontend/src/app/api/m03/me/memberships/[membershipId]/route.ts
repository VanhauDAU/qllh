import { m01ErrorResponse } from "@qllh/backend/m01";
import { getStudentActor } from "@qllh/backend/m02";
import { getMemberClass } from "@qllh/services";
import { jsonResponse } from "@/lib/m01-route";
type Context = { params: Promise<{ membershipId: string }> };
export async function GET(request: Request, context: Context) {
  try {
    const actor = await getStudentActor(request.headers);
    const { membershipId } = await context.params;
    return jsonResponse({ data: await getMemberClass(actor, membershipId) });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
