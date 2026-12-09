import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { jsonResponse, readJson } from "@/lib/m01-route";
import { changeMembership } from "@qllh/services";
type Context = { params: Promise<{ membershipId: string }> };
export async function POST(request: Request, context: Context) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    const { membershipId } = await context.params;
    return jsonResponse({
      data: await changeMembership(
        actor,
        membershipId,
        "WITHDRAW",
        await readJson(request),
      ),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
