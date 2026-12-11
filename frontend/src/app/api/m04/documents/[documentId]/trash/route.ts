import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { trashDocument } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

type Context = { params: Promise<{ documentId: string }> };

/** Vào thùng rác; `release` gỡ những nơi đang dùng đã chọn trước (8.6). */
export async function POST(request: Request, context: Context) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    const { documentId } = await context.params;
    return jsonResponse({
      data: await trashDocument(
        actor,
        documentId,
        request.headers.get("content-type")?.includes("application/json")
          ? await readJson(request)
          : {},
      ),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
