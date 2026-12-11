import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { listAttendanceRevisions } from "@qllh/services";
import { jsonResponse } from "@/lib/m01-route";
type Context = { params: Promise<{ attendanceId: string }> };
/** Lịch sử ghi/sửa một ô điểm danh (mới nhất trước), cho hộp sửa ô. */
export async function GET(request: Request, context: Context) {
  try {
    const actor = await getTeacherActor(request.headers);
    const { attendanceId } = await context.params;
    return jsonResponse({
      data: await listAttendanceRevisions(actor, attendanceId),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
