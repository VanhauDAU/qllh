import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { disconnectGoogle, getGoogleIntegrationStatus } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

/** Trạng thái kết nối Google của workspace (không có token). */
export async function GET(request: Request) {
  try {
    const actor = await getTeacherActor(request.headers);
    return jsonResponse({ data: await getGoogleIntegrationStatus(actor) });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}

/** Ngắt kết nối: thu hồi ở Google, xóa token ở QLLH; link cũ giữ nguyên. */
export async function DELETE(request: Request) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    await readJson(request);
    return jsonResponse({ data: await disconnectGoogle(actor) });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
