import { getM01Actor, m01ErrorResponse } from "@qllh/backend/m01";
import {
  createSupportRequest,
  listSupportRequests,
  updateSupportRequestStatus,
} from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

export async function GET(request: Request) {
  try {
    const actor = await getM01Actor(request.headers, {
      admin: true,
      requireAdminTwoFactor: true,
    });
    const url = new URL(request.url);
    return jsonResponse({
      data: await listSupportRequests(actor, {
        status: url.searchParams.get("status") ?? undefined,
        page: Number(url.searchParams.get("page") ?? 1),
      }),
    });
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

export async function PATCH(request: Request) {
  try {
    const actor = await getM01Actor(request.headers, {
      admin: true,
      requireAdminTwoFactor: true,
      mutation: true,
    });
    const body = (await readJson(request)) as Record<string, unknown>;
    return jsonResponse({
      data: await updateSupportRequestStatus(actor, {
        requestId: String(body.requestId ?? ""),
        status: String(body.status ?? ""),
      }),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
