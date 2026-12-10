import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { getDocument, updateDocument } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

type Context = { params: Promise<{ documentId: string }> };

/** Chi tiết tài liệu. */
export async function GET(request: Request, context: Context) {
  try {
    const actor = await getTeacherActor(request.headers);
    const { documentId } = await context.params;
    return jsonResponse({ data: await getDocument(actor, documentId) });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}

/** Sửa tên/mô tả/nhãn/yêu thích/thư mục. */
export async function PATCH(request: Request, context: Context) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    const { documentId } = await context.params;
    return jsonResponse({
      data: await updateDocument(actor, documentId, await readJson(request)),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
