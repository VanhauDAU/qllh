import { getM01Actor, m01ErrorResponse } from "@qllh/backend/m01";
import { createSupportRequest, listSupportRequests } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

export async function GET(request: Request) {
  try {
    const actor = await getM01Actor(request.headers, {
      admin: true,
      requireAdminTwoFactor: true,
    });
    return jsonResponse({ data: await listSupportRequests(actor) });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const actor = await getM01Actor(request.headers, { mutation: true });
    return jsonResponse(
      { data: await createSupportRequest(actor, await readJson(request)) },
      { status: 201 },
    );
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
