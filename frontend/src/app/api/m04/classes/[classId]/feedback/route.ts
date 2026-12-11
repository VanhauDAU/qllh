import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { getClassFeedbackSummary } from "@qllh/services";
import { jsonResponse } from "@/lib/m01-route";

type Context = { params: Promise<{ classId: string }> };
/** Tóm tắt nhận xét theo buổi của lớp (chấm trạng thái ở bộ chọn buổi). */
export async function GET(request: Request, context: Context) {
  try {
    return jsonResponse({
      data: await getClassFeedbackSummary(
        await getTeacherActor(request.headers),
        (await context.params).classId,
      ),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
