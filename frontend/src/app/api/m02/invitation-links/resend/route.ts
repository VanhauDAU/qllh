import { m01ErrorResponse } from "@qllh/backend/m01";
import { requestId } from "@qllh/backend/m02";
import { requestInvitationLink } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

export async function POST(request: Request) {
  try {
    const body = await readJson(request);
    return jsonResponse(
      { data: await requestInvitationLink(body, requestId(request.headers)) },
      { status: 202 },
    );
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
