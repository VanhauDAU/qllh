import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { deleteFolder } from "@qllh/services";
import { jsonResponse } from "@/lib/m01-route";

type Context = { params: Promise<{ folderId: string }> };

/** Xóa thư mục rỗng. */
export async function POST(request: Request, context: Context) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    const { folderId } = await context.params;
    return jsonResponse({ data: await deleteFolder(actor, folderId) });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
