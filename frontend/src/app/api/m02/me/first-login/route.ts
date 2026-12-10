import { m01ErrorResponse } from "@qllh/backend/m01";
import { completeFirstLogin } from "@qllh/backend/m02";
import { jsonResponse, readJson } from "@/lib/m01-route";

/** Học viên đổi mật khẩu tạm và bổ sung hồ sơ ở lần đăng nhập đầu (ADR 0009). */
export async function POST(request: Request) {
  try {
    const body = await readJson(request);
    return jsonResponse({
      data: await completeFirstLogin(body, request.headers),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
