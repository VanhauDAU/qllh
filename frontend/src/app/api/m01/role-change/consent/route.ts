import { randomUUID } from "node:crypto";
import { m01ErrorResponse } from "@qllh/backend/m01";
import { executeRoleChangeByToken } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

export async function POST(request: Request) {
  try {
    const body = (await readJson(request)) as { token?: unknown };
    return jsonResponse({
      data: await executeRoleChangeByToken(
        String(body.token ?? ""),
        request.headers.get("x-request-id") ?? randomUUID(),
      ),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
