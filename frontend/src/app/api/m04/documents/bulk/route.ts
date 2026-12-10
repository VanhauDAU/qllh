import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { bulkDocuments } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

/** Thao tác hàng loạt, báo kết quả từng mục. */
export async function POST(request: Request) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    return jsonResponse({
      data: await bulkDocuments(actor, await readJson(request)),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
