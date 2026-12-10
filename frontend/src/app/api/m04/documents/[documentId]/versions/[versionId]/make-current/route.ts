import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { makeVersionCurrent } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

type Context = { params: Promise<{ documentId: string; versionId: string }> };

/** Đặt làm phiên bản hiện tại. */
export async function POST(request: Request, context: Context) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    const { documentId, versionId } = await context.params;
    return jsonResponse({
      data: await makeVersionCurrent(
        actor,
        documentId,
        versionId,
        await readJson(request),
      ),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
