import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { serveTeacherObject } from "@qllh/services";
import { m04FileResponse, m04ServeOptions } from "@/lib/m04-file-response";

type Context = { params: Promise<{ assetId: string }> };

/**
 * Giáo viên xem trước/tải tệp của workspace (thiết kế 8.4). Học viên đi qua
 * route nghiệp vụ (chia sẻ, nhật ký) để quyết định quyền tải xuống.
 */
export async function GET(request: Request, context: Context) {
  try {
    const actor = await getTeacherActor(request.headers);
    const { assetId } = await context.params;
    return m04FileResponse(
      await serveTeacherObject(actor, assetId, m04ServeOptions(request)),
    );
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
