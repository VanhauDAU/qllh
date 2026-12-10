import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { trashDocument } from "@qllh/services";
import { jsonResponse } from "@/lib/m01-route";

type Context = { params: Promise<{ documentId: string }> };

/** Vào thùng rác. */
export async function POST(request: Request, context: Context) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    const { documentId } = await context.params;
    return jsonResponse({ data: await trashDocument(actor, documentId) });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
