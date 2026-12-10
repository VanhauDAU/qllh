import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { switchShareVersion } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

type Context = { params: Promise<{ shareId: string }> };

/** Đổi phiên bản cho lớp. */
export async function POST(request: Request, context: Context) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    const { shareId } = await context.params;
    return jsonResponse({
      data: await switchShareVersion(actor, shareId, await readJson(request)),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
