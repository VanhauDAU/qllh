import { getM01Actor, m01ErrorResponse } from "@qllh/backend/m01";
import { getOwnProfile, updateOwnProfile } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

export async function GET(request: Request) {
  try {
    const actor = await getM01Actor(request.headers);
    return jsonResponse({ data: await getOwnProfile(actor) });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const actor = await getM01Actor(request.headers, { mutation: true });
    return jsonResponse({
      data: await updateOwnProfile(actor, await readJson(request)),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
