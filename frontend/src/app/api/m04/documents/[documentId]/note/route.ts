import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { saveDocumentNote } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

type Context = { params: Promise<{ documentId: string }> };

/** Ghi chú nội bộ (chỉ giáo viên). */
export async function PUT(request: Request, context: Context) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    const { documentId } = await context.params;
    return jsonResponse({
      data: await saveDocumentNote(actor, documentId, await readJson(request)),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
