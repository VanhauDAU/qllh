import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { deleteDraftLessons } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

/** Xóa nhiều buổi nháp một lần; buổi có phụ thuộc được giữ lại (`kept`). */
export async function POST(request: Request) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });

    return jsonResponse({
      data: await deleteDraftLessons(actor, await readJson(request)),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
