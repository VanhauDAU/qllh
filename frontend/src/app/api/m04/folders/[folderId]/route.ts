import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { updateFolder } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

type Context = { params: Promise<{ folderId: string }> };

/** Đổi tên/màu/mô tả/yêu thích. */
export async function PATCH(request: Request, context: Context) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    const { folderId } = await context.params;
    return jsonResponse({
      data: await updateFolder(actor, folderId, await readJson(request)),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
