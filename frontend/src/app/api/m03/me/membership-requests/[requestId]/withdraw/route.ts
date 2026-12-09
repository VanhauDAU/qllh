import { m01ErrorResponse } from "@qllh/backend/m01";
import { getStudentActor } from "@qllh/backend/m02";
import { jsonResponse, readJson } from "@/lib/m01-route";
import { withdrawMyMembershipRequest } from "@qllh/services";
type Context = { params: Promise<{ requestId: string }> };
export async function POST(request: Request, context: Context) {
  try {
    const actor = await getStudentActor(request.headers, { mutation: true });
    const { requestId } = await context.params;
    const body = (await readJson(request)) as {
      membershipId: string;
      expectedVersion: number;
    };
    return jsonResponse({
      data: await withdrawMyMembershipRequest(
        actor,
        body.membershipId,
        requestId,
        body,
      ),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
