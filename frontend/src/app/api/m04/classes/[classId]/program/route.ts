import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { getProgram } from "@qllh/services";
import { jsonResponse } from "@/lib/m01-route";

type Context = { params: Promise<{ classId: string }> };
/** Tab Chương trình: tổng quan lớp + danh sách buổi kèm tóm tắt giáo án (ADR 0013). */
export async function GET(request: Request, context: Context) {
  try {
    return jsonResponse({
      data: await getProgram(
        await getTeacherActor(request.headers),
        (await context.params).classId,
      ),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
