import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { saveAttendancePrivateNote } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

type Context = { params: Promise<{ attendanceId: string }> };

/** Ghi chú nội bộ của giáo viên cho một kết quả điểm danh (không vào DTO học viên). */
export async function PUT(request: Request, context: Context) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    const { attendanceId } = await context.params;
    return jsonResponse({
      data: await saveAttendancePrivateNote(
        actor,
        attendanceId,
        await readJson(request),
      ),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
