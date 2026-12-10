import { m01ErrorResponse } from "@qllh/backend/m01";
import { reissueCredential } from "@qllh/backend/m02";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { jsonResponse, readJson } from "@/lib/m01-route";

/** Cấp lại mật khẩu tạm cho học viên chưa đổi mật khẩu (ADR 0009). */
export async function POST(
  request: Request,
  context: RouteContext<"/api/m02/classes/[classId]/accounts/[userId]/reissue">,
) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    const { classId, userId } = await context.params;
    const body = await readJson(request);
    return jsonResponse(
      { data: await reissueCredential(actor, classId, userId, body) },
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
