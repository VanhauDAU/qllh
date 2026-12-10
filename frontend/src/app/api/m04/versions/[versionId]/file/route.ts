import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { serveTeacherVersion } from "@qllh/services";
import { m04FileResponse, m04ServeOptions } from "@/lib/m04-file-response";

type Context = { params: Promise<{ versionId: string }> };

/** Giáo viên xem trước/tải tệp của một phiên bản (`?download=1` để tải). */
export async function GET(request: Request, context: Context) {
  try {
    const actor = await getTeacherActor(request.headers);
    const { versionId } = await context.params;
    return m04FileResponse(
      await serveTeacherVersion(actor, versionId, m04ServeOptions(request)),
    );
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
