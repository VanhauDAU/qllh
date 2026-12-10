import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { shareImpact } from "@qllh/services";
import { jsonResponse } from "@/lib/m01-route";

type Context = { params: Promise<{ shareId: string }> };

/** Hậu quả khi thu hồi. */
export async function GET(request: Request, context: Context) {
  try {
    const actor = await getTeacherActor(request.headers);
    const { shareId } = await context.params;
    return jsonResponse({ data: await shareImpact(actor, shareId) });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
