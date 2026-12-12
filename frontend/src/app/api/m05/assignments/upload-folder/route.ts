import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { ensureAssignmentFolder } from "@qllh/services";
import { jsonResponse } from "@/lib/m01-route";

/** Thư mục kho nhận tệp tải lên từ trình soạn đề (tạo khi chưa có). */
export async function POST(request: Request) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    return jsonResponse({ data: await ensureAssignmentFolder(actor) });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
