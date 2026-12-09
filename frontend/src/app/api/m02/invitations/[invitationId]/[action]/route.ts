import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { DomainError } from "@qllh/domain";
import {
  reissueInvitation,
  resendInvitation,
  revokeInvitation,
} from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

type Actor = Awaited<ReturnType<typeof getTeacherActor>>;
const actions: Record<
  string,
  (actor: Actor, id: string, body: unknown) => Promise<unknown>
> = {
  resend: (actor, id) => resendInvitation(actor, id),
  revoke: revokeInvitation,
  reissue: reissueInvitation,
};

export async function POST(
  request: Request,
  context: RouteContext<"/api/m02/invitations/[invitationId]/[action]">,
) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    const { invitationId, action } = await context.params;
    const handler = actions[action];
    if (!handler) throw new DomainError("NOT_FOUND", undefined, 404);
    const body = await readJson(request);
    return jsonResponse({ data: await handler(actor, invitationId, body) });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
