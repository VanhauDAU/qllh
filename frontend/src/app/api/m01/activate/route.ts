import { activateTeacher, m01ErrorResponse } from "@qllh/backend/m01";
import { jsonResponse, readJson } from "@/lib/m01-route";

export async function POST(request: Request) {
  try {
    const body = (await readJson(request)) as Record<string, unknown>;
    const result = await activateTeacher({
      token: String(body.token ?? ""),
      password: String(body.password ?? ""),
      phone: String(body.phone ?? ""),
      locale: String(body.locale ?? "vi"),
      timezone: String(body.timezone ?? "Asia/Ho_Chi_Minh"),
      requestId: request.headers.get("x-request-id") ?? undefined,
    });
    return jsonResponse({ data: result }, { status: 201 });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
