import { m01ErrorResponse } from "@qllh/backend/m01";
import { getStudentActor } from "@qllh/backend/m02";
import { jsonResponse, readJson } from "@/lib/m01-route";
import {
  listMyMembershipRequests,
  submitMembershipRequest,
} from "@qllh/services";
type Context = { params: Promise<{ membershipId: string }> };
export async function GET(request: Request, context: Context) {
  try {
    const actor = await getStudentActor(request.headers);
    const { membershipId } = await context.params;
    return jsonResponse({
      data: await listMyMembershipRequests(actor, membershipId),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
export async function POST(request: Request, context: Context) {
  try {
    const actor = await getStudentActor(request.headers, { mutation: true });
    const { membershipId } = await context.params;
    return jsonResponse(
      {
        data: await submitMembershipRequest(
          actor,
          membershipId,
          await readJson(request),
        ),
      },
      { status: 201 },
    );
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
