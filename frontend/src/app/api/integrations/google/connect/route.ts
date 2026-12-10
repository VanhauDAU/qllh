import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { startGoogleConnect } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

/** Bắt đầu kết nối Google: trả URL màn đồng ý (state + PKCE lưu DB 10 phút). */
export async function POST(request: Request) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    return jsonResponse({
      data: await startGoogleConnect(actor, await readJson(request)),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
