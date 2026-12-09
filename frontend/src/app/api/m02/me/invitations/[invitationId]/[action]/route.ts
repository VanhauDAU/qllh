import { m01ErrorResponse } from "@qllh/backend/m01";
import { getStudentActor } from "@qllh/backend/m02";
import { DomainError } from "@qllh/domain";
import { acceptInvitation, declineInvitation } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

export async function POST(
  request: Request,
  context: RouteContext<"/api/m02/me/invitations/[invitationId]/[action]">,
) {
  try {
    const actor = await getStudentActor(request.headers, { mutation: true });
    const { invitationId, action } = await context.params;
    const body = await readJson(request);
    if (action === "accept")
      return jsonResponse({
        data: await acceptInvitation(actor, invitationId, body),
      });
    if (action === "decline")
      return jsonResponse({
        data: await declineInvitation(actor, invitationId, body),
      });
    throw new DomainError("NOT_FOUND", undefined, 404);
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
