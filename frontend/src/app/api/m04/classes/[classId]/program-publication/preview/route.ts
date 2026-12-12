import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { previewProgramAction } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

type Context = { params: Promise<{ classId: string }> };
/** Xem trước công bố/hẹn/ẩn cho 1–50 buổi: không ghi gì, trả token 5 phút. */
export async function POST(request: Request, context: Context) {
  try {
    const { classId } = await context.params;
    return jsonResponse({
      data: await previewProgramAction(
        await getTeacherActor(request.headers, { mutation: true }),
        classId,
        await readJson(request),
      ),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
