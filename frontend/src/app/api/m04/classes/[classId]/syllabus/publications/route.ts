import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { getSyllabusPublicationHistory } from "@qllh/services";
import { jsonResponse } from "@/lib/m01-route";

type Context = { params: Promise<{ classId: string }> };
/** Lịch sử công bố tổng quan; `revisionId` để xem một bản. */
export async function GET(request: Request, context: Context) {
  try {
    const { classId } = await context.params;
    return jsonResponse({
      data: await getSyllabusPublicationHistory(
        await getTeacherActor(request.headers),
        classId,
        Object.fromEntries(new URL(request.url).searchParams),
      ),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
