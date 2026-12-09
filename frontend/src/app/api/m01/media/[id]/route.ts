import { getM01Actor, m01ErrorResponse } from "@qllh/backend/m01";
import { createMediaDownloadUrl } from "@qllh/services";
import { jsonResponse } from "@/lib/m01-route";

export async function GET(
  request: Request,
  context: RouteContext<"/api/m01/media/[id]">,
) {
  try {
    let actor = await getM01Actor(request.headers);
    if (actor.role === "ADMIN")
      actor = await getM01Actor(request.headers, {
        admin: true,
        requireAdminTwoFactor: true,
      });
    const { id } = await context.params;
    return jsonResponse({ data: await createMediaDownloadUrl(actor, id) });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
