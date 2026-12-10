import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { listAddableStudents } from "@qllh/services";
import { jsonResponse } from "@/lib/m01-route";

/** Học viên đang hoạt động của workspace, để chọn khi tạo lớp mới. */
export async function GET(request: Request) {
  try {
    const actor = await getTeacherActor(request.headers);
    return jsonResponse({ data: await listAddableStudents(actor) });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
