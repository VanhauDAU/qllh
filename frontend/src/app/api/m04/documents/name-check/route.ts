import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { checkDocumentNames } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

/** Kiểm tra trùng tên trước khi tải lên (chỉ đọc). */
export async function POST(request: Request) {
  try {
    const actor = await getTeacherActor(request.headers);
    return jsonResponse({
      data: await checkDocumentNames(actor, await readJson(request)),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
