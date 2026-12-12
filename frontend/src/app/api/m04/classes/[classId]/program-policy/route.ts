import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { updateProgramPolicy } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

type Context = { params: Promise<{ classId: string }> };
/** Cài đặt công bố mặc định của lớp: chỉ gợi ý, không tự hẹn (ADR 0015, D08). */
export async function PUT(request: Request, context: Context) {
  try {
    const { classId } = await context.params;
    return jsonResponse({
      data: await updateProgramPolicy(
        await getTeacherActor(request.headers, { mutation: true }),
        classId,
        await readJson(request),
      ),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
