import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { saveFeedbackDraft } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

type Context = { params: Promise<{ lessonId: string; membershipId: string }> };
/** Tự lưu bản nháp nhận xét của một học viên (`expectedVersion`). */
export async function PUT(request: Request, context: Context) {
  try {
    const { lessonId, membershipId } = await context.params;
    return jsonResponse({
      data: await saveFeedbackDraft(
        await getTeacherActor(request.headers, { mutation: true }),
        lessonId,
        membershipId,
        await readJson(request),
      ),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
