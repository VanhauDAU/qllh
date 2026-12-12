import { m01ErrorResponse } from "@qllh/backend/m01";
import { getStudentActor } from "@qllh/backend/m02";
import { getMyProgram } from "@qllh/services";
import { jsonResponse } from "@/lib/m01-route";

type Context = { params: Promise<{ membershipId: string }> };
/** Học viên: lộ trình lớp và trạng thái mở từng buổi, không kèm chữ (ADR 0015). */
export async function GET(request: Request, context: Context) {
  try {
    return jsonResponse({
      data: await getMyProgram(
        await getStudentActor(request.headers),
        (await context.params).membershipId,
      ),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
