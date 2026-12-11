import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { correctAttendance } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";
type Context = { params: Promise<{ attendanceId: string }> };
/** Sửa một ô đã lưu trên bảng điểm danh của lớp (bắt buộc lý do, ADR 0013). */
export async function POST(request: Request, context: Context) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    const { attendanceId } = await context.params;
    return jsonResponse({
      data: await correctAttendance(
        actor,
        attendanceId,
        await readJson(request),
      ),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
