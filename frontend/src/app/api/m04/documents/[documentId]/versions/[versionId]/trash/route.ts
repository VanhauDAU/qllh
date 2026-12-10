import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { removeVersion } from "@qllh/services";
import { jsonResponse } from "@/lib/m01-route";

type Context = { params: Promise<{ documentId: string; versionId: string }> };

/** Bỏ phiên bản. */
export async function POST(request: Request, context: Context) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    const { documentId, versionId } = await context.params;
    return jsonResponse({
      data: await removeVersion(actor, documentId, versionId),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
