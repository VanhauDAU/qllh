import {
  createSessionLimitChallenge,
  m01ErrorResponse,
  resolveSessionLimitChallenge,
} from "@qllh/backend/m01";
import { jsonResponse, readJson } from "@/lib/m01-route";

export async function POST(request: Request) {
  try {
    const body = (await readJson(request)) as Record<string, unknown>;
    return jsonResponse({
      data: await createSessionLimitChallenge({
        email: String(body.email ?? ""),
        password: String(body.password ?? ""),
      }),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}

export async function DELETE(request: Request) {
  try {
    const body = (await readJson(request)) as Record<string, unknown>;
    return jsonResponse({
      data: await resolveSessionLimitChallenge({
        challenge: String(body.challenge ?? ""),
        sessionId: String(body.sessionId ?? ""),
        requestId: request.headers.get("x-request-id") ?? undefined,
      }),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
