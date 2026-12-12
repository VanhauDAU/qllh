import { m01ErrorResponse } from "@qllh/backend/m01";
import { getStudentActor } from "@qllh/backend/m02";
import { getMyProgramLesson } from "@qllh/services";
import { jsonResponse } from "@/lib/m01-route";

type Context = { params: Promise<{ membershipId: string; lessonId: string }> };
/** Học viên: nội dung một buổi, chỉ có chữ khi buổi đang mở (ADR 0015). */
export async function GET(request: Request, context: Context) {
  try {
    const { membershipId, lessonId } = await context.params;
    return jsonResponse({
      data: await getMyProgramLesson(
        await getStudentActor(request.headers),
        membershipId,
        lessonId,
      ),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
