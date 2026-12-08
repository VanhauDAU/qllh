import { getM01Actor, m01ErrorResponse } from "@qllh/backend/m01";
import { listOwnSessions, revokeOwnSession } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

export async function GET(request: Request) {
  try {
    const actor = await getM01Actor(request.headers);
    return jsonResponse({ data: await listOwnSessions(actor) });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}

export async function DELETE(request: Request) {
  try {
    const actor = await getM01Actor(request.headers, { mutation: true });
    const body = (await readJson(request)) as { sessionId?: unknown };
    return jsonResponse({
      data: await revokeOwnSession(actor, String(body.sessionId ?? "")),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
