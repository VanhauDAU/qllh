import { m01ErrorResponse } from "@qllh/backend/m01";
import { activateStudent } from "@qllh/backend/m02";
import { jsonResponse, readJson } from "@/lib/m01-route";

/** Q04 bước 1: tạo tài khoản Student từ lời mời; sau đó đăng nhập để nhận lời. */
export async function POST(request: Request) {
  try {
    const body = await readJson(request);
    return jsonResponse(
      { data: await activateStudent(body, request.headers) },
      { status: 201 },
    );
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
